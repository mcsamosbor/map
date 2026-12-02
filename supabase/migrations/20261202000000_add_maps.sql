-- Поддержка нескольких карт (миров) сервера: основная карта и отдельная PvE-карта.
-- Все существующие данные относятся к основной карте ('main').
-- Список допустимых карт задан check-констрейнтами и продублирован в src/types/map.ts —
-- при добавлении новой карты нужно обновить оба места.
--
-- Обратная совместимость со старым клиентом: map_id везде имеет default 'main',
-- а get_map_roots принимает p_map_id с default 'main'.

-- ============ blocks ============

alter table "public"."blocks"
  add column "map_id" text not null default 'main';

alter table "public"."blocks"
  add constraint "blocks_map_id_check" check (map_id in ('main', 'pve'));

create index "idx_blocks_map_id" on "public"."blocks" using btree (map_id);

-- ============ transitions ============
-- map_id перехода всегда равен map_id блоков, которые он соединяет:
-- проставляется триггером, переходы между разными картами запрещены.

alter table "public"."transitions"
  add column "map_id" text not null default 'main';

alter table "public"."transitions"
  add constraint "transitions_map_id_check" check (map_id in ('main', 'pve'));

create index "idx_transitions_map_id" on "public"."transitions" using btree (map_id);

update public.transitions t
   set map_id = b.map_id
  from public.blocks b
 where b.id = t.from_block_id;

create or replace function "public"."transitions_set_map"()
  returns trigger
  language plpgsql
  security definer
  set search_path = 'public'
as $function$
declare
  from_map text;
  to_map   text;
begin
  select b.map_id into from_map from public.blocks b where b.id = new.from_block_id;
  select b.map_id into to_map from public.blocks b where b.id = new.to_block_id;
  if from_map is distinct from to_map then
    raise exception 'Transition must connect blocks of the same map (% vs %)', from_map, to_map;
  end if;
  new.map_id := coalesce(from_map, new.map_id);
  return new;
end;
$function$;

drop trigger if exists "transitions_set_map_trigger" on "public"."transitions";
create trigger "transitions_set_map_trigger"
  before insert or update of from_block_id, to_block_id on "public"."transitions"
  for each row execute function "public"."transitions_set_map"();

grant execute on function "public"."transitions_set_map"() to "postgres", "service_role";

-- ============ comments ============
-- Для комментариев к точке карты map_id определяет, на какой карте стоит маркер.
-- Для комментариев к блокам и ответов поле информационное (клиент пишет текущую карту).

alter table "public"."comments"
  add column "map_id" text not null default 'main';

alter table "public"."comments"
  add constraint "comments_map_id_check" check (map_id in ('main', 'pve'));

drop index if exists "public"."idx_comments_map_location";
create index "idx_comments_map_location" on "public"."comments" using btree (map_id, layer, map_x, map_y);

-- Старая сигнатура без карты заменяется новой (p_map_id с default — старые вызовы продолжают работать).
drop function if exists "public"."get_map_roots"(integer, integer, integer, integer, integer);

create or replace function "public"."get_map_roots"(
  p_layer integer,
  p_min_x integer,
  p_max_x integer,
  p_min_y integer,
  p_max_y integer,
  p_map_id text default 'main'
)
returns table (
  id               bigint,
  created_at       timestamp with time zone,
  updated_at       timestamp with time zone,
  author_id        uuid,
  author_name      text,
  author_avatar_url text,
  text             text,
  parent_id        bigint,
  root_id          bigint,
  block_id         bigint,
  map_x            double precision,
  map_y            double precision,
  layer            integer,
  expires_at       timestamp with time zone
)
language sql
stable
security definer
set search_path = 'public'
as $function$
  select
    c.id,
    c.created_at,
    c.updated_at,
    c.author_id,
    coalesce(
      nullif(au.raw_user_meta_data -> 'custom_claims' ->> 'global_name', ''),
      nullif(au.raw_user_meta_data ->> 'name', ''),
      nullif(au.raw_user_meta_data ->> 'full_name', ''),
      nullif(au.raw_user_meta_data ->> 'username', ''),
      au.email
    ) as author_name,
    nullif(au.raw_user_meta_data ->> 'avatar_url', '') as author_avatar_url,
    c.text,
    c.parent_id,
    c.root_id,
    c.block_id,
    c.map_x,
    c.map_y,
    c.layer,
    c.expires_at
  from public.comments c
  left join auth.users au on au.id = c.author_id
  where c.parent_id is null
    and c.block_id is null
    and c.map_id = p_map_id
    and c.layer = p_layer
    and c.map_x between p_min_x and p_max_x
    and c.map_y between p_min_y and p_max_y
    and (c.expires_at is null or c.expires_at > now())
  order by c.created_at asc;
$function$;

grant execute on function "public"."get_map_roots"(integer, integer, integer, integer, integer, text) to "anon", "authenticated", "postgres", "service_role";

comment on column "public"."blocks"."map_id" is 'Map (world) of the block: main | pve';
comment on column "public"."transitions"."map_id" is 'Map of the connected blocks (set by transitions_set_map trigger)';
comment on column "public"."comments"."map_id" is 'Map where a map-point comment is placed: main | pve';
