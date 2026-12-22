-- Что стоит посреди коридора: правка fence_type из мода Samosbor Nav.
--
--   {"kind":"fence","slot":0,"was":null,"set":"solid"} в apply_map_edits
--
-- Значения fence_type: missing — ничего, hole — решётка с проходом в два блока, solid — насквозь не пройти,
-- stairs_left и stairs_right — лестница на следующий слот во всю ширину коридора, верхний край у левого или правого торца.
-- Поворот корпуса меняет stairs_left и stairs_right местами, как и остальные левые и правые названия.
-- В функциях добавлены только новые ветки, остальное повторяет add_map_edits.sql и add_block_edits.sql.

create or replace function "public"."map_edit_turn"(p_block_id bigint, p_data jsonb)
  returns jsonb
  language plpgsql
  set search_path = ''
as $function$
declare
  v_data  jsonb := p_data;
  v_floor record;
  v_left  jsonb := p_data -> 'left_flight';
  v_right jsonb := p_data -> 'right_flight';
begin
  v_data := jsonb_set(v_data, '{direction}', to_jsonb(public.map_edit_opposite(p_data ->> 'direction')), true);
  v_data := public.map_edit_set(v_data, '{left_flight}', v_right);
  v_data := public.map_edit_set(v_data, '{right_flight}', v_left);

  if jsonb_typeof(p_data -> 'floors_data') = 'object' then
    for v_floor in select key, value from jsonb_each(p_data -> 'floors_data') loop
      if jsonb_typeof(v_floor.value -> 'passages_data') = 'object' then
        v_data := jsonb_set(v_data, array['floors_data', v_floor.key, 'passages_data'],
                            public.map_edit_swap_keys(v_floor.value -> 'passages_data'));
      end if;
      if jsonb_typeof(v_floor.value -> 'flight_statuses') = 'object' then
        v_data := jsonb_set(v_data, array['floors_data', v_floor.key, 'flight_statuses'],
                            public.map_edit_swap_keys(v_floor.value -> 'flight_statuses'));
      end if;
      if v_floor.value ->> 'fence_type' in ('stairs_left', 'stairs_right') then
        v_data := jsonb_set(v_data, array['floors_data', v_floor.key, 'fence_type'],
                            case v_floor.value ->> 'fence_type' when 'stairs_left' then '"stairs_right"'::jsonb else '"stairs_left"'::jsonb end);
      end if;
    end loop;
  end if;

  update public.transitions t
     set from_position = public.map_edit_opposite(t.from_position), updated_at = now()
   where t.from_block_id = p_block_id;
  update public.transitions t
     set to_position = public.map_edit_opposite(t.to_position), updated_at = now()
   where t.to_block_id = p_block_id;

  return v_data;
end;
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
  v_fences  constant text[] := array['missing', 'hole', 'solid', 'stairs_left', 'stairs_right'];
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

    if v_kind in ('passage', 'flight', 'transition', 'fence') and (v_slot is null or v_slot !~ '^-?\d{1,3}$') then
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

    elsif v_kind = 'fence' then
      if not coalesce(v_edit ->> 'set', '') = any (v_fences) then
        raise exception 'Неверная правка перегородки: %', v_edit using errcode = '22023';
      end if;
      v_path := array['floors_data', v_slot, 'fence_type'];
      v_old := v_data #>> v_path;
      if v_old is distinct from (v_edit ->> 'was') then
        raise exception 'Карта уже изменилась: перегородка на этаже %', v_slot using errcode = '40001';
      end if;
      v_data := public.map_edit_set(v_data, v_path, v_edit -> 'set');
      v_log := v_log || jsonb_build_object('kind', 'fence', 'slot', v_slot::integer, 'was', v_old, 'set', v_edit ->> 'set');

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

    elsif v_kind = 'floors' then
      if coalesce(v_edit ->> 'was_min', '') !~ '^-?\d{1,3}$' or coalesce(v_edit ->> 'was_max', '') !~ '^-?\d{1,3}$'
         or coalesce(v_edit ->> 'min', '') !~ '^-?\d{1,2}$' or coalesce(v_edit ->> 'max', '') !~ '^-?\d{1,2}$'
         or (v_edit ->> 'min')::integer > (v_edit ->> 'was_min')::integer
         or (v_edit ->> 'max')::integer < (v_edit ->> 'was_max')::integer then
        raise exception 'Неверная правка этажей: %', v_edit using errcode = '22023';
      end if;
      if coalesce(v_data ->> 'min_floor', '0') <> (v_edit ->> 'was_min') or coalesce(v_data ->> 'max_floor', '0') <> (v_edit ->> 'was_max') then
        raise exception 'Карта уже изменилась: этажи от % до %', v_data ->> 'min_floor', v_data ->> 'max_floor' using errcode = '40001';
      end if;
      v_log := v_log || jsonb_build_object('kind', 'floors', 'was_min', v_data -> 'min_floor', 'was_max', v_data -> 'max_floor',
                                           'min', (v_edit ->> 'min')::integer, 'max', (v_edit ->> 'max')::integer);
      v_data := v_data || jsonb_build_object('min_floor', (v_edit ->> 'min')::integer, 'max_floor', (v_edit ->> 'max')::integer);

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
  v_before jsonb;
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
            or exists (select 1 from jsonb_array_elements(e.edits) x where (x ->> 'to_block_id')::bigint = any (v_blocks) or (x ->> 'block_id')::bigint = any (v_blocks)))
  ) then
    raise exception 'Сначала отмените более поздние правки этого корпуса' using errcode = '55000';
  end if;

  v_before := public.map_edit_links(v_blocks);
  for v_edit in select value from jsonb_array_elements(v_row.edits) with ordinality o(value, n) order by n desc loop
    v_target := coalesce((v_edit ->> 'block_id')::bigint, v_row.block_id);
    select b.data into v_data from public.blocks b where b.id = v_target for update;
    if v_data is null then
      raise exception 'Корпуса % больше нет на карте', v_target using errcode = 'P0002';
    end if;

    if v_edit ->> 'kind' = 'create' then
      -- Удаляем, только если корпус остался таким, каким его создал мод, и к нему ничего не привязали.
      if (v_data - 'floors_data') <> (v_edit -> 'data')
         or jsonb_path_exists(v_data, '$.floors_data.*.*.*')
         or jsonb_path_exists(v_data, '$.floors_data.*.fence_type ? (@ != "missing")')
         or exists (select 1 from public.transitions t where t.from_block_id = v_target or t.to_block_id = v_target)
         or exists (select 1 from public.comments c where c.block_id = v_target) then
        raise exception 'Корпус после этого меняли вручную, удалить его можно на сайте' using errcode = '40001';
      end if;
      -- Вместе с корпусом удалится и эта запись журнала.
      delete from public.blocks b where b.id = v_target;
      return;
    end if;

    if v_edit ->> 'kind' in ('passage', 'flight') then
      v_path := array['floors_data', v_edit ->> 'slot',
                      case v_edit ->> 'kind' when 'passage' then 'passages_data' else 'flight_statuses' end, v_edit ->> 'pos'];
      if v_data #>> v_path is distinct from (v_edit ->> 'set') then
        raise exception 'Этаж % после этого меняли вручную', v_edit ->> 'slot' using errcode = '40001';
      end if;
      v_data := public.map_edit_set(v_data, v_path, nullif(v_edit -> 'was', 'null'::jsonb));
    elsif v_edit ->> 'kind' = 'fence' then
      v_path := array['floors_data', v_edit ->> 'slot', 'fence_type'];
      if v_data #>> v_path is distinct from (v_edit ->> 'set') then
        raise exception 'Перегородку на этаже % после этого меняли вручную', v_edit ->> 'slot' using errcode = '40001';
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
    elsif v_edit ->> 'kind' = 'move' then
      perform public.map_edit_move(v_target, v_edit -> 'tall', (v_edit ->> 'set')::integer, (v_edit ->> 'was')::integer, true);
      continue;
    elsif v_edit ->> 'kind' = 'floors' then
      if v_data ->> 'min_floor' is distinct from v_edit ->> 'min' or v_data ->> 'max_floor' is distinct from v_edit ->> 'max' then
        raise exception 'Этажи после этого меняли вручную' using errcode = '40001';
      end if;
      v_data := public.map_edit_set(v_data, '{min_floor}', nullif(v_edit -> 'was_min', 'null'::jsonb));
      v_data := public.map_edit_set(v_data, '{max_floor}', nullif(v_edit -> 'was_max', 'null'::jsonb));
    elsif v_edit ->> 'kind' = 'turn' then
      v_data := public.map_edit_turn(v_target, v_data);
    end if;

    update public.blocks b set data = v_data, updated_at = now() where b.id = v_target;
  end loop;

  if v_row.edits @> '[{"kind":"move"}]' then
    perform public.map_edit_check_links(v_blocks, v_before);
  end if;

  update public.map_edits e set undone_at = now(), undone_by = auth.uid() where e.id = p_id;
end;
$function$;
