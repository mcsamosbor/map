-- Правки мест (постов) из мода Samosbor Nav: новый вид правки для apply_map_edits и undo_map_edit.
--
--   {"kind":"place","type":"repairman","floor":-4,"set":"add"}     — отметить место, которого нет на карте
--   {"kind":"place","type":"repairman","floor":0,"set":"remove"}   — убрать отметку
--
-- floor — отображаемый номер этажа, как в data.places. Если отметка уже есть (или её уже нет), отклоняется весь вызов.
-- В обеих функциях добавлены только ветки 'place' и переменные для них, остальное повторяет add_map_edits.sql.

-- Номер отметки в списке places или null.
create or replace function "public"."map_edit_place_at"(p_data jsonb, p_type text, p_floor text)
  returns integer
  language sql
  immutable
  set search_path = ''
as $function$
  select (o.n - 1)::integer
    from jsonb_array_elements(case when jsonb_typeof(p_data -> 'places') = 'array' then p_data -> 'places' else '[]'::jsonb end)
         with ordinality o(value, n)
   where o.value ->> 'type' = p_type and o.value ->> 'floor' = p_floor::integer::text
   order by o.n
   limit 1;
$function$;

-- Вставить отметку на указанное место списка; если список короче — в конец.
create or replace function "public"."map_edit_place_insert"(p_data jsonb, p_at integer, p_item jsonb)
  returns jsonb
  language sql
  immutable
  set search_path = ''
as $function$
  select jsonb_insert(
    case when jsonb_typeof(p_data -> 'places') = 'array' then p_data else jsonb_set(p_data, '{places}', '[]'::jsonb, true) end,
    array['places', p_at::text], p_item);
$function$;

create or replace function "public"."apply_map_edits"(p_block_id bigint, p_edits jsonb, p_source text default '')
  returns bigint
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_block   public.blocks%rowtype;
  v_other   public.blocks%rowtype;
  v_data    jsonb;
  v_edit    jsonb;
  v_kind    text;
  v_slot    text;
  v_pos     text;
  v_path    text[];
  v_old     text;
  v_id      bigint;
  v_log     jsonb := '[]'::jsonb;
  v_exits   constant text[] := array['up_left', 'up_right', 'right', 'down_right', 'down_left', 'left'];
  v_flights constant text[] := array['left_flight', 'right_flight'];
  v_at      integer;
  v_places  constant text[] := array['liquidator', 'repairman', 'cleaner', 'plumber', 'generator', 'board', 'mail', 'theatre',
                                     'hospital', 'party', 'gym', 'laundry', 'postal', 'overview', 'racing', 'hockey', 'spleef',
                                     'pool', 'warehouse', 'shower', 'toilet', 'gallery'];
begin
  if not public.is_map_editor() then
    raise exception 'Нужна роль редактора карты' using errcode = '42501';
  end if;
  if p_edits is null or jsonb_typeof(p_edits) <> 'array' or jsonb_array_length(p_edits) not between 1 and 300 then
    raise exception 'Ожидается список от 1 до 300 правок' using errcode = '22023';
  end if;

  select * into v_block from public.blocks b where b.id = p_block_id for update;
  if not found then
    raise exception 'Корпуса % нет на карте', p_block_id using errcode = 'P0002';
  end if;
  v_data := v_block.data;

  for v_edit in select value from jsonb_array_elements(p_edits) loop
    v_kind := v_edit ->> 'kind';
    v_slot := v_edit ->> 'slot';
    v_pos  := v_edit ->> 'pos';

    if v_kind in ('passage', 'flight', 'transition') and (v_slot is null or v_slot !~ '^-?\d{1,3}$') then
      raise exception 'Неверный этаж: %', v_edit using errcode = '22023';
    end if;

    if v_kind in ('passage', 'flight') then
      if v_kind = 'passage' then
        if v_pos is null or not v_pos = any (v_exits) or coalesce(v_edit ->> 'set', '') not in ('normal', 'noway') then
          raise exception 'Неверная правка прохода: %', v_edit using errcode = '22023';
        end if;
        v_path := array['floors_data', v_slot, 'passages_data', v_pos];
      else
        if v_pos is null or not v_pos = any (v_flights) or coalesce(v_edit ->> 'set', '') not in ('free', 'blocked') then
          raise exception 'Неверная правка лестницы: %', v_edit using errcode = '22023';
        end if;
        v_path := array['floors_data', v_slot, 'flight_statuses', v_pos];
      end if;
      v_old := v_data #>> v_path;
      if v_old is distinct from (v_edit ->> 'was') then
        raise exception 'Карта уже изменилась: этаж %, %', v_slot, v_pos using errcode = '40001';
      end if;
      v_data := public.map_edit_set(v_data, v_path, v_edit -> 'set');
      v_log := v_log || jsonb_build_object('kind', v_kind, 'slot', v_slot::integer, 'pos', v_pos, 'was', v_old, 'set', v_edit ->> 'set');

    elsif v_kind = 'stairs' then
      if v_pos is null or not v_pos = any (v_flights) then
        raise exception 'Неверная правка лестницы: %', v_edit using errcode = '22023';
      end if;
      if jsonb_typeof(v_data -> v_pos) = 'object' then
        raise exception 'Карта уже изменилась: %', v_pos using errcode = '40001';
      end if;
      v_data := jsonb_set(v_data, array[v_pos], '{"type":"stairs"}'::jsonb, true);
      v_log := v_log || jsonb_build_object('kind', 'stairs', 'pos', v_pos);

    elsif v_kind = 'transition' then
      if v_pos is null or not v_pos = any (v_exits)
         or v_edit ->> 'to_pos' is null or not (v_edit ->> 'to_pos') = any (v_exits)
         or coalesce(v_edit ->> 'to_slot', '') !~ '^-?\d{1,3}$'
         or coalesce(v_edit ->> 'to_block_id', '') !~ '^\d+$'
         or (v_edit ->> 'to_block_id')::bigint = p_block_id then
        raise exception 'Неверный переход: %', v_edit using errcode = '22023';
      end if;
      select * into v_other from public.blocks b where b.id = (v_edit ->> 'to_block_id')::bigint for update;
      if not found or v_other.map_id <> v_block.map_id then
        raise exception 'Соседнего корпуса нет на этой карте: %', v_edit using errcode = 'P0002';
      end if;
      if exists (
        select 1 from public.transitions t
         where (t.from_block_id = p_block_id and t.from_floor = v_slot::integer and t.from_position = v_pos)
            or (t.to_block_id = p_block_id and t.to_floor = v_slot::integer and t.to_position = v_pos)
            or (t.from_block_id = v_other.id and t.from_floor = (v_edit ->> 'to_slot')::integer and t.from_position = v_edit ->> 'to_pos')
            or (t.to_block_id = v_other.id and t.to_floor = (v_edit ->> 'to_slot')::integer and t.to_position = v_edit ->> 'to_pos')
      ) then
        raise exception 'Карта уже изменилась: переход на этаже % занят', v_slot using errcode = '40001';
      end if;

      -- Как и на сайте, закрытый проход при создании перехода становится обычным.
      v_path := array['floors_data', v_slot, 'passages_data', v_pos];
      v_old := v_data #>> v_path;
      if coalesce(v_old, case when v_pos in ('left', 'right') then 'normal' else 'noway' end) = 'noway' then
        v_data := public.map_edit_set(v_data, v_path, '"normal"'::jsonb);
        v_log := v_log || jsonb_build_object('kind', 'passage', 'slot', v_slot::integer, 'pos', v_pos, 'was', v_old, 'set', 'normal');
      end if;
      v_path := array['floors_data', v_edit ->> 'to_slot', 'passages_data', v_edit ->> 'to_pos'];
      v_old := v_other.data #>> v_path;
      if coalesce(v_old, case when v_edit ->> 'to_pos' in ('left', 'right') then 'normal' else 'noway' end) = 'noway' then
        update public.blocks b
           set data = public.map_edit_set(b.data, v_path, '"normal"'::jsonb), updated_at = now()
         where b.id = v_other.id;
        v_log := v_log || jsonb_build_object('kind', 'passage', 'block_id', v_other.id, 'slot', (v_edit ->> 'to_slot')::integer,
                                             'pos', v_edit ->> 'to_pos', 'was', v_old, 'set', 'normal');
      end if;

      insert into public.transitions (from_block_id, to_block_id, from_floor, from_position, to_floor, to_position)
      values (p_block_id, v_other.id, v_slot::integer, v_pos, (v_edit ->> 'to_slot')::integer, v_edit ->> 'to_pos')
      returning id into v_id;
      v_log := v_log || jsonb_build_object('kind', 'transition', 'id', v_id, 'slot', v_slot::integer, 'pos', v_pos,
                                           'to_block_id', v_other.id, 'to_slot', (v_edit ->> 'to_slot')::integer, 'to_pos', v_edit ->> 'to_pos');

    elsif v_kind = 'place' then
      if not coalesce(v_edit ->> 'type', '') = any (v_places) or coalesce(v_edit ->> 'floor', '') !~ '^-?\d{1,3}$'
         or coalesce(v_edit ->> 'set', '') not in ('add', 'remove') then
        raise exception 'Неверная правка места: %', v_edit using errcode = '22023';
      end if;
      v_at := public.map_edit_place_at(v_data, v_edit ->> 'type', v_edit ->> 'floor');
      if (v_edit ->> 'set' = 'add') = (v_at is not null) then
        raise exception 'Карта уже изменилась: % на этаже %', v_edit ->> 'type', v_edit ->> 'floor' using errcode = '40001';
      end if;
      if v_at is null then
        v_at := case when jsonb_typeof(v_data -> 'places') = 'array' then jsonb_array_length(v_data -> 'places') else 0 end;
        v_data := public.map_edit_place_insert(v_data, v_at, jsonb_build_object('type', v_edit ->> 'type', 'floor', (v_edit ->> 'floor')::integer));
        v_log := v_log || jsonb_build_object('kind', 'place', 'type', v_edit ->> 'type', 'floor', (v_edit ->> 'floor')::integer, 'set', 'add');
      else
        v_log := v_log || jsonb_build_object('kind', 'place', 'type', v_edit ->> 'type', 'floor', (v_edit ->> 'floor')::integer, 'set', 'remove',
                                             'at', v_at, 'item', v_data -> 'places' -> v_at);
        v_data := v_data #- array['places', v_at::text];
      end if;

    elsif v_kind = 'turn' then
      if jsonb_array_length(p_edits) <> 1 then
        raise exception 'Поворот отправляется отдельно от других правок' using errcode = '22023';
      end if;
      v_data := public.map_edit_turn(p_block_id, v_data);
      v_log := v_log || jsonb_build_object('kind', 'turn');

    else
      raise exception 'Неизвестная правка: %', v_edit using errcode = '22023';
    end if;
  end loop;

  update public.blocks b set data = v_data, updated_at = now() where b.id = p_block_id;
  insert into public.map_edits (author_id, map_id, block_id, source, edits)
  values (auth.uid(), v_block.map_id, p_block_id, left(coalesce(p_source, ''), 100), v_log)
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function "public"."undo_map_edit"(p_id bigint)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_row    public.map_edits%rowtype;
  v_edit   jsonb;
  v_target bigint;
  v_data   jsonb;
  v_path   text[];
  v_blocks bigint[];
  v_at     integer;
begin
  if not public.is_map_editor() then
    raise exception 'Нужна роль редактора карты' using errcode = '42501';
  end if;
  select * into v_row from public.map_edits e where e.id = p_id for update;
  if not found or v_row.undone_at is not null then
    raise exception 'Правка не найдена или уже отменена' using errcode = 'P0002';
  end if;

  -- Вместе с корпусом правка могла открыть проход у соседа, поэтому очередь отмены общая для обоих.
  select array_agg(distinct x) into v_blocks
    from (select v_row.block_id as x
          union all
          select (value ->> 'block_id')::bigint from jsonb_array_elements(v_row.edits) where value ? 'block_id'
          union all
          select (value ->> 'to_block_id')::bigint from jsonb_array_elements(v_row.edits) where value ? 'to_block_id') s;
  if exists (
    select 1 from public.map_edits e
     where e.id > p_id and e.undone_at is null
       and (e.block_id = any (v_blocks)
            or exists (select 1 from jsonb_array_elements(e.edits) x where (x ->> 'to_block_id')::bigint = any (v_blocks)))
  ) then
    raise exception 'Сначала отмените более поздние правки этого корпуса' using errcode = '55000';
  end if;

  for v_edit in select value from jsonb_array_elements(v_row.edits) with ordinality o(value, n) order by n desc loop
    v_target := coalesce((v_edit ->> 'block_id')::bigint, v_row.block_id);
    select b.data into v_data from public.blocks b where b.id = v_target for update;
    if v_data is null then
      raise exception 'Корпуса % больше нет на карте', v_target using errcode = 'P0002';
    end if;

    if v_edit ->> 'kind' in ('passage', 'flight') then
      v_path := array['floors_data', v_edit ->> 'slot',
                      case v_edit ->> 'kind' when 'passage' then 'passages_data' else 'flight_statuses' end, v_edit ->> 'pos'];
      if v_data #>> v_path is distinct from (v_edit ->> 'set') then
        raise exception 'Этаж % после этого меняли вручную', v_edit ->> 'slot' using errcode = '40001';
      end if;
      v_data := public.map_edit_set(v_data, v_path, nullif(v_edit -> 'was', 'null'::jsonb));
    elsif v_edit ->> 'kind' = 'stairs' then
      v_data := v_data - (v_edit ->> 'pos');
    elsif v_edit ->> 'kind' = 'transition' then
      delete from public.transitions t where t.id = (v_edit ->> 'id')::bigint;
    elsif v_edit ->> 'kind' = 'place' then
      v_at := public.map_edit_place_at(v_data, v_edit ->> 'type', v_edit ->> 'floor');
      if (v_edit ->> 'set' = 'add') <> (v_at is not null) then
        raise exception 'Места на этаже % после этого меняли вручную', v_edit ->> 'floor' using errcode = '40001';
      end if;
      if v_at is not null then
        v_data := v_data #- array['places', v_at::text];
      else
        v_data := public.map_edit_place_insert(v_data, (v_edit ->> 'at')::integer, v_edit -> 'item');
      end if;
    elsif v_edit ->> 'kind' = 'turn' then
      v_data := public.map_edit_turn(v_target, v_data);
    end if;

    update public.blocks b set data = v_data, updated_at = now() where b.id = v_target;
  end loop;

  update public.map_edits e set undone_at = now(), undone_by = auth.uid() where e.id = p_id;
end;
$function$;

revoke all on function "public"."map_edit_place_at"(jsonb, text, text) from public, "anon", "authenticated";
revoke all on function "public"."map_edit_place_insert"(jsonb, integer, jsonb) from public, "anon", "authenticated";
