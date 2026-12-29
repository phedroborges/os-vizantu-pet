-- O campo "Formato" vira "Tipo de peça": sete tipos fixos, um só por demanda.
-- Anúncio deixa de ser tipo e vira uma marcação à parte (tasks.is_ad).
-- Marca, Interno e Direcionamento deixam de existir como tipo, e os planos
-- antigos de marca viram planos de processo comuns.
-- Nenhuma demanda é apagada; prazo, status e responsável não mudam.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';

alter table public.tasks add column if not exists is_ad boolean not null default false;
-- Valor já combinado de uma peça entregue, quando não segue o tipo atual.
alter table public.tasks add column if not exists paid_as text
  check (paid_as in ('reels','estatico','carrossel','manual','canva','nenhum'));

-- Como estava antes, para conferir ou desfazer.
create table if not exists public.piece_types_backup (
  source text not null,
  id uuid not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (source, id)
);
alter table public.piece_types_backup enable row level security;
revoke all on public.piece_types_backup from public, anon, authenticated;
insert into public.piece_types_backup (source, id, data)
  select 'tags', g.id, to_jsonb(g) from public.tags g where g.kind in ('formato', 'canal')
  union all
  select 'plans', p.id, jsonb_build_object('kind', p.kind) from public.plans p where p.kind = 'brand'
  union all
  select 'tasks', t.id, jsonb_build_object('name', t.name, 'naming_prefix', t.naming_prefix, 'naming_number', t.naming_number,
    'format_tag_ids', t.format_tag_ids, 'channel_tag_ids', t.channel_tag_ids) from public.tasks t
on conflict do nothing;

-- Um formato fora desta lista ficaria sem destino: melhor parar do que perder.
do $$
declare extra text;
begin
  select string_agg(label, ', ') into extra from public.tags where kind = 'formato' and lower(label) not in (
    'reels','vídeo','vídeo longo','stories','carrossel','estático','impresso','apresentação','anúncios','capa de catálogo',
    'capa de destaque','capa do facebook','capa do whatsapp','capa gmn','moldura','página do facebook','placa de informações',
    'pdf','contrato','direcionamento','interno','marca');
  if extra is not null then raise exception 'Formato sem destino: %', extra; end if;
end $$;

insert into public.tags (id, kind, label, created_at)
  select gen_random_uuid(), 'formato', wanted.label, now()
  from (values ('Reels'),('Vídeo longo'),('Stories'),('Carrossel'),('Estático'),('Impresso'),('Apresentação')) wanted(label)
  where not exists (select 1 from public.tags t where t.kind = 'formato' and lower(t.label) = lower(wanted.label));

create or replace function public.task_format_prefix(format_ids uuid[])
returns text language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select case lower(t.label)
      when 'reels' then 'V' when 'vídeo longo' then 'V'
      when 'carrossel' then 'C' when 'estático' then 'E' when 'stories' then 'S'
      when 'impresso' then 'I' when 'apresentação' then 'AP'
      else 'T' end
    from unnest(format_ids) with ordinality f(id, position)
    join public.tags t on t.id = f.id and t.kind = 'formato'
    order by f.position
    limit 1
  ), 'T');
$$;
revoke all on function public.task_format_prefix(uuid[]) from public;
grant execute on function public.task_format_prefix(uuid[]) to service_role;

-- A mesma leitura que o Financeiro faz do tipo e do título.
create function pg_temp.rate_of(text_in text) returns text language sql immutable as $$
  select case
    when x ~ 'manual.*marca' then 'manual'
    when x ~ 'canva|apresentacao' then 'canva'
    when x ~ 'carross' then 'carrossel'
    when x ~ 'reel|video' then 'reels'
    when x ~ 'estatico|feed|story|stories' then 'estatico'
    else 'nenhum' end
  from (select translate(lower(text_in), 'áàâãéêíóôõúç', 'aaaaeeiooouc') x) s
$$;

create temp table piece_change on commit drop as
with had as (
  select t.id, t.name, t.status, t.plan_id, t.due_date, t.created_at,
    coalesce((select array_agg(g.label order by f.position) from unnest(t.format_tag_ids) with ordinality f(id, position)
      join public.tags g on g.id = f.id and g.kind = 'formato'), '{}') as formats,
    coalesce((select array_agg(g.label order by f.position) from unnest(t.channel_tag_ids) with ordinality f(id, position)
      join public.tags g on g.id = f.id and g.kind = 'canal'), '{}') as channels
  from public.tasks t
), chosen as (
  select had.*, coalesce(
    -- Quem já dizia onde a peça aparece manda, na mesma ordem que dava o código.
    (select case when lower(l) = 'vídeo' then 'Reels' else l end from unnest(formats) with ordinality u(l, n)
      where lower(l) in ('reels','vídeo','vídeo longo','carrossel','estático','stories') order by n limit 1),
    (select case
        when lower(l) like 'capa%' or lower(l) in ('moldura','página do facebook') then 'Estático'
        when lower(l) in ('impresso','placa de informações','pdf') then 'Impresso'
        when lower(l) = 'apresentação' or (lower(l) = 'marca' and name ~* '·\s*apresentação$') then 'Apresentação'
      end from unnest(formats) with ordinality u(l, n)
      where lower(l) like 'capa%' or lower(l) in ('moldura','página do facebook','impresso','placa de informações','pdf','apresentação')
        or (lower(l) = 'marca' and name ~* '·\s*apresentação$')
      order by n limit 1),
    -- Os que tinham só "Anúncios" eram todos vídeo falado.
    case when 'Anúncios' = any(formats) then 'Reels' end
  ) as piece
  from had
)
select chosen.*,
  'Anúncios' = any(formats) as ad,
  coalesce((select array_agg(c order by n) from unnest(channels) with ordinality u(c, n) where c not in ('Interno','Canva','Palestras')), '{}') as kept_channels,
  case when status in ('aprovado','finalizado')
    and pg_temp.rate_of(array_to_string(formats, ' ') || ' ' || name) <> pg_temp.rate_of(coalesce(piece, '') || ' ' || name)
    then pg_temp.rate_of(array_to_string(formats, ' ') || ' ' || name) end as keep_rate
from chosen;

do $$
declare item record;
begin
  for item in select * from piece_change
    where cardinality(formats) > 0 and (formats <> array[piece] or piece is null) or channels <> kept_channels
    order by plan_id, due_date nulls last, created_at, id
  loop
    update public.tasks t set
      format_tag_ids = coalesce((select array_agg(g.id) from (select id from public.tags where kind = 'formato' and label = item.piece limit 1) g), '{}'),
      channel_tag_ids = coalesce((select array_agg(f.id order by f.position) from unnest(t.channel_tag_ids) with ordinality f(id, position)
        join public.tags g on g.id = f.id and g.kind = 'canal' and g.label = any(item.kept_channels)), '{}'),
      is_ad = t.is_ad or item.ad,
      paid_as = item.keep_rate
    where t.id = item.id;
    -- Os nomes antigos ficam escritos no histórico, porque as etiquetas saem.
    update public.tasks t set comments = t.comments || coalesce((
      select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'author', 'Sistema', 'kind', 'activity', 'fieldKey', e.field,
        'oldValue', e.old, 'newValue', e.new, 'text', 'Padronização do tipo de peça pedida por Phedro.', 'createdAt', now()))
      from (values
        ('formatTagIds', to_jsonb(item.formats), to_jsonb(array_remove(array[item.piece], null))),
        ('channelTagIds', to_jsonb(item.channels), to_jsonb(item.kept_channels)),
        ('name', to_jsonb(item.name), to_jsonb(t.name))
      ) e(field, old, new) where e.old <> e.new), '[]'::jsonb)
    where t.id = item.id;
  end loop;
end $$;

update public.plans set kind = 'process' where kind = 'brand';
delete from public.tags where kind = 'canal' and label in ('Interno','Canva','Palestras');
delete from public.tags where kind = 'formato' and label not in ('Reels','Vídeo longo','Stories','Carrossel','Estático','Impresso','Apresentação');

-- Demanda criada num plano de tráfego pago já nasce como anúncio. Roda depois
-- do gatilho que descobre o plano (ordem alfabética).
create or replace function public.task_ad_from_paid_plan()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if not new.is_ad then
    new.is_ad := exists (select 1 from public.plans p where p.id = new.plan_id and p.track = 'paid');
  end if;
  return new;
end $$;
revoke all on function public.task_ad_from_paid_plan() from public;
grant execute on function public.task_ad_from_paid_plan() to service_role;
drop trigger if exists zy_task_paid_ad on public.tasks;
create trigger zy_task_paid_ad before insert on public.tasks
  for each row execute function public.task_ad_from_paid_plan();
commit;
