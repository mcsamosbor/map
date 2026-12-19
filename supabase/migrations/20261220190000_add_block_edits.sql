-- Корпуса из мода Samosbor Nav: создание по внутриигровой карте, исправление слоя и числа этажей.
--
--   create_map_block(p_map_id, p_block, p_source)  — новый корпус
--   move_map_blocks(p_blocks, p_source)            — слой и двойные этажи одного корпуса или связанных переходами
--   {"kind":"floors","was_min":0,"was_max":5,"min":-2,"max":9} в apply_map_edits — добавить этажи сверху и снизу
--
-- floors_data и концы переходов хранят физические слоты. Картограф, не зная о двойном этаже, вписал их по номерам
-- этажей, поэтому при добавлении высокого этажа всё, что выше него, сдвигается вместе с номерами.
-- После переезда концы каждого перехода обязаны остаться друг против друга, иначе отклоняется всё.
-- Отмена создания удаляет корпус, если его с тех пор не меняли.
-- В apply_map_edits и undo_map_edit добавлены только новые ветки, остальное повторяет add_place_edits.sql.

-- p_block: {"name":"ВТ-5","x":-2,"y":1,"layer":1,"direction":"up","min":-6,"max":0,"double":[0],"triple":[]}
create or replace function "public"."create_map_block"(p_map_id text, p_block jsonb, p_source text default '')
  returns bigint
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_data   jsonb;
  v_name   text := p_block ->> 'name';
  v_min    integer;
  v_max    integer;
  v_double jsonb := coalesce(p_block -> 'double', '[]'::jsonb);
  v_triple jsonb := coalesce(p_block -> 'triple', '[]'::jsonb);
  v_key    text;
  v_id     bigint;
begin
  if not public.is_map_editor() then
    raise exception 'Нужна роль редактора карты' using errcode = '42501';
  end if;
  if p_map_id is null or p_map_id not in ('main', 'pve') then
    raise exception 'Неизвестная карта: %', p_map_id using errcode = '22023';
  end if;
  if coalesce(v_name, '') !~ '^[А-ЯЁ]{1,3}-\d{1,3}$' or coalesce(p_block ->> 'direction', '') not in ('up', 'right', 'down', 'left') then
    raise exception 'Неверный корпус: %', p_block using errcode = '22023';
  end if;
  foreach v_key in array array['x', 'y', 'layer', 'min', 'max'] loop
    if coalesce(p_block ->> v_key, '') !~ '^-?\d{1,2}$' then
      raise exception 'Неверный корпус: %', p_block using errcode = '22023';
    end if;
  end loop;
  v_min := (p_block ->> 'min')::integer;
  v_max := (p_block ->> 'max')::integer;
  if v_min > v_max or jsonb_typeof(v_double) <> 'array' or jsonb_typeof(v_triple) <> 'array' then
    raise exception 'Неверные этажи: %', p_block using errcode = '22023';
  end if;
  for v_key in select value #>> '{}' from jsonb_array_elements(v_double || v_triple) loop
    if coalesce(v_key, '') !~ '^-?\d{1,2}$' or v_key::integer not between v_min and v_max then
      raise exception 'Неверные этажи: %', p_block using errcode = '22023';
    end if;
  end loop;

  -- Два картографа могут прислать один корпус одновременно.
  perform pg_advisory_xact_lock(hashtextextended('create_map_block:' || p_map_id || ':' || v_name, 0));
  if exists (select 1 from public.blocks b where b.map_id = p_map_id and b.data ->> 'name' = v_name) then
    raise exception 'Корпус % уже есть на карте', v_name using errcode = '40001';
  end if;

  v_data := jsonb_build_object(
    'name', v_name, 'direction', p_block ->> 'direction', 'places', '[]'::jsonb,
    'position_x', (p_block ->> 'x')::integer, 'position_y', (p_block ->> 'y')::integer,
    'layer', (p_block ->> 'layer')::integer, 'min_floor', v_min, 'max_floor', v_max);
  if v_double <> '[]'::jsonb then
    v_data := v_data || jsonb_build_object('double_floors', v_double);
  end if;
  if v_triple <> '[]'::jsonb then
    v_data := v_data || jsonb_build_object('triple_floors', v_triple);
  end if;

  insert into public.blocks (data, position_x, position_y, layer, map_id)
  values (v_data, (p_block ->> 'x')::integer, (p_block ->> 'y')::integer, (p_block ->> 'layer')::integer, p_map_id)
  returning id into v_id;
  insert into public.map_edits (author_id, map_id, block_id, source, edits)
  values (auth.uid(), p_map_id, v_id, left(coalesce(p_source, ''), 100),
          jsonb_build_array(jsonb_build_object('kind', 'create', 'data', v_data)));
  return v_id;
end;
$function$;

-- ============ переезд ============

-- Первый слот отображаемого этажа: каждый высокий этаж ниже добавляет лишние слоты.
create or replace function "public"."map_edit_first_slot"(p_data jsonb, p_floor integer)
  returns integer
  language sql
  immutable
  set search_path = ''
as $function$
  select p_floor
    + (select count(*)::integer from jsonb_array_elements_text(coalesce(p_data -> 'double_floors', '[]'::jsonb)) f where f::integer < p_floor)
    + (select 2 * count(*)::integer from jsonb_array_elements_text(coalesce(p_data -> 'triple_floors', '[]'::jsonb)) f where f::integer < p_floor);
$function$;

-- Сдвинуть слот: p_steps — [{"at": первый слот высокого этажа, "by": лишних слотов}]. Назад — null, если слот лишний.
create or replace function "public"."map_edit_shift"(p_slot integer, p_steps jsonb, p_back boolean)
  returns integer
  language sql
  immutable
  set search_path = ''
as $function$
  select case
    when not p_back then p_slot + coalesce(sum((s ->> 'by')::integer) filter (where (s ->> 'at')::integer < p_slot), 0)::integer
    when bool_or(p_slot > (s ->> 'at')::integer and p_slot <= (s ->> 'at')::integer + (s ->> 'by')::integer) then null
    else p_slot - coalesce(sum((s ->> 'by')::integer) filter (where (s ->> 'at')::integer < p_slot), 0)::integer
  end
  from jsonb_array_elements(p_steps) s;
$function$;

-- Переставить корпус со слоя p_was на p_set, добавив (или при отмене убрав) высокие этажи p_tall: {"0": 2}.
create or replace function "public"."map_edit_move"(p_block_id bigint, p_tall jsonb, p_was integer, p_set integer, p_back boolean)
  returns void
  language plpgsql
  set search_path = ''
as $function$
declare
  v_block  public.blocks%rowtype;
  v_data   jsonb;
  v_steps  jsonb := '[]'::jsonb;
  v_floor  record;
  v_key    text;
begin
  select * into v_block from public.blocks b where b.id = p_block_id for update;
  if not found then
    raise exception 'Корпуса % нет на карте', p_block_id using errcode = 'P0002';
  end if;
  v_data := v_block.data;
  if v_block.layer <> p_was then
    raise exception 'Карта уже изменилась: у корпуса % слой %', v_data ->> 'name', v_block.layer using errcode = '40001';
  end if;

  for v_floor in select key::integer as floor, value::integer as height from jsonb_each_text(p_tall) order by 1 loop
    v_key := case v_floor.height when 2 then 'double_floors' else 'triple_floors' end;
    if p_back <> coalesce(v_data -> v_key, '[]'::jsonb) @> to_jsonb(v_floor.floor)
       or not p_back and (coalesce(v_data -> 'double_floors', '[]'::jsonb) || coalesce(v_data -> 'triple_floors', '[]'::jsonb)) @> to_jsonb(v_floor.floor) then
      raise exception 'Карта уже изменилась: высокий этаж % корпуса %', v_floor.floor, v_data ->> 'name' using errcode = '40001';
    end if;
    if v_floor.floor not between coalesce((v_data ->> 'min_floor')::integer, 0) and coalesce((v_data ->> 'max_floor')::integer, 0) then
      raise exception 'Этажа % нет у корпуса %', v_floor.floor, v_data ->> 'name' using errcode = '22023';
    end if;
    v_steps := v_steps || jsonb_build_object('at', public.map_edit_first_slot(v_data, v_floor.floor), 'by', v_floor.height - 1);
  end loop;

  if p_back and (
    exists (select 1 from jsonb_object_keys(coalesce(v_data -> 'floors_data', '{}'::jsonb)) k where public.map_edit_shift(k::integer, v_steps, true) is null)
    or exists (select 1 from public.transitions t
                where t.from_block_id = p_block_id and public.map_edit_shift(t.from_floor, v_steps, true) is null
                   or t.to_block_id = p_block_id and public.map_edit_shift(t.to_floor, v_steps, true) is null)
  ) then
    raise exception 'На высоком этаже корпуса % уже что-то отметили', v_data ->> 'name' using errcode = '40001';
  end if;

  if jsonb_typeof(v_data -> 'floors_data') = 'object' then
    v_data := jsonb_set(v_data, '{floors_data}', coalesce(
      (select jsonb_object_agg(public.map_edit_shift(key::integer, v_steps, p_back)::text, value) from jsonb_each(v_data -> 'floors_data')), '{}'::jsonb));
  end if;
  if p_tall <> '{}'::jsonb then
    update public.transitions t set from_floor = public.map_edit_shift(t.from_floor, v_steps, p_back), updated_at = now() where t.from_block_id = p_block_id;
    update public.transitions t set to_floor = public.map_edit_shift(t.to_floor, v_steps, p_back), updated_at = now() where t.to_block_id = p_block_id;
  end if;
  for v_floor in select key::integer as floor, value::integer as height from jsonb_each_text(p_tall) order by 1 loop
    v_key := case v_floor.height when 2 then 'double_floors' else 'triple_floors' end;
    v_data := jsonb_set(v_data, array[v_key], coalesce(
      (select jsonb_agg(f order by f) from (
         select value::integer as f from jsonb_array_elements_text(coalesce(v_data -> v_key, '[]'::jsonb)) where value::integer <> v_floor.floor
         union all select v_floor.floor where not p_back) s), '[]'::jsonb), true);
    if v_data -> v_key = '[]'::jsonb then
      v_data := v_data - v_key;
    end if;
  end loop;

  v_data := jsonb_set(v_data, '{layer}', to_jsonb(p_set), true);
  update public.blocks b set data = v_data, layer = p_set, updated_at = now() where b.id = p_block_id;
end;
$function$;

-- На сколько слоёв расходятся концы каждого перехода этих корпусов. Обычно на 0, у выходов по лестнице на 1.
create or replace function "public"."map_edit_links"(p_blocks bigint[])
  returns jsonb
  language sql
  stable
  set search_path = ''
as $function$
  select coalesce(jsonb_object_agg(t.id, a.layer + t.from_floor - b.layer - t.to_floor), '{}'::jsonb)
    from public.transitions t
    join public.blocks a on a.id = t.from_block_id
    join public.blocks b on b.id = t.to_block_id
   where t.from_block_id = any (p_blocks) or t.to_block_id = any (p_blocks);
$function$;

-- После переезда концы переходов обязаны остаться друг против друга.
create or replace function "public"."map_edit_check_links"(p_blocks bigint[], p_before jsonb)
  returns void
  language plpgsql
  set search_path = ''
as $function$
declare
  v_bad record;
begin
  select a.data ->> 'name' as a, b.data ->> 'name' as b into v_bad
    from jsonb_each(public.map_edit_links(p_blocks)) n
    join public.transitions t on t.id = n.key::bigint
    join public.blocks a on a.id = t.from_block_id
    join public.blocks b on b.id = t.to_block_id
   where n.value is distinct from p_before -> n.key
   limit 1;
  if found then
    raise exception 'Переход % — % разошёлся бы по слоям: двигайте корпуса вместе', v_bad.a, v_bad.b using errcode = '55000';
  end if;
end;
$function$;

-- p_blocks: [{"block_id":455,"was":0,"set":-4,"tall":{"0":2}}, …] — все корпуса двигаются вместе или никто.
create or replace function "public"."move_map_blocks"(p_blocks jsonb, p_source text default '')
  returns bigint
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_item   jsonb;
  v_ids    bigint[] := '{}';
  v_log    jsonb := '[]'::jsonb;
  v_map    text;
  v_before jsonb;
  v_id     bigint;
begin
  if not public.is_map_editor() then
    raise exception 'Нужна роль редактора карты' using errcode = '42501';
  end if;
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' or jsonb_array_length(p_blocks) not between 1 and 50 then
    raise exception 'Ожидается список от 1 до 50 корпусов' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_blocks) loop
    if coalesce(v_item ->> 'block_id', '') !~ '^\d+$' or coalesce(v_item ->> 'was', '') !~ '^-?\d{1,3}$' or coalesce(v_item ->> 'set', '') !~ '^-?\d{1,2}$'
       or jsonb_typeof(v_item -> 'tall') is distinct from 'object'
       or exists (select 1 from jsonb_each_text(v_item -> 'tall') where key !~ '^-?\d{1,2}$' or coalesce(value, '') not in ('2', '3'))
       or (v_item ->> 'block_id')::bigint = any (v_ids) then
      raise exception 'Неверный переезд: %', v_item using errcode = '22023';
    end if;
    v_ids := v_ids || (v_item ->> 'block_id')::bigint;
  end loop;
  if (select count(distinct b.map_id) from public.blocks b where b.id = any (v_ids)) > 1 then
    raise exception 'Корпуса с разных карт' using errcode = '22023';
  end if;

  v_before := public.map_edit_links(v_ids);
  for v_item in select value from jsonb_array_elements(p_blocks) order by (value ->> 'block_id')::bigint loop
    perform public.map_edit_move((v_item ->> 'block_id')::bigint, v_item -> 'tall', (v_item ->> 'was')::integer, (v_item ->> 'set')::integer, false);
    v_log := v_log || jsonb_build_object('kind', 'move', 'block_id', (v_item ->> 'block_id')::bigint, 'was', (v_item ->> 'was')::integer,
                                         'set', (v_item ->> 'set')::integer, 'tall', v_item -> 'tall');
  end loop;
  perform public.map_edit_check_links(v_ids, v_before);

  select b.map_id into v_map from public.blocks b where b.id = v_ids[1];
  insert into public.map_edits (author_id, map_id, block_id, source, edits)
  values (auth.uid(), v_map, v_ids[1], left(coalesce(p_source, ''), 100), v_log)
  returning id into v_id;
  return v_id;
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

revoke all on function "public"."create_map_block"(text, jsonb, text) from public, "anon", "authenticated";
revoke all on function "public"."move_map_blocks"(jsonb, text) from public, "anon", "authenticated";
revoke all on function "public"."map_edit_first_slot"(jsonb, integer) from public, "anon", "authenticated";
revoke all on function "public"."map_edit_shift"(integer, jsonb, boolean) from public, "anon", "authenticated";
revoke all on function "public"."map_edit_move"(bigint, jsonb, integer, integer, boolean) from public, "anon", "authenticated";
revoke all on function "public"."map_edit_links"(bigint[]) from public, "anon", "authenticated";
revoke all on function "public"."map_edit_check_links"(bigint[], jsonb) from public, "anon", "authenticated";
grant execute on function "public"."create_map_block"(text, jsonb, text) to "authenticated", "service_role";
grant execute on function "public"."move_map_blocks"(jsonb, text) to "authenticated", "service_role";
