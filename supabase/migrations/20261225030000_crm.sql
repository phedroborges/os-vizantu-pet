-- CRM: funil, leads, atividades, origem e a conversa do WhatsApp.
-- Só cria tabelas novas (crm_*). Nada do que já existe muda. Só o servidor lê e
-- escreve: RLS ligado, sem política, como no resto do app.
--
-- Contato é a pessoa (um por número de WhatsApp). Negócio é a oportunidade de
-- venda dela: é o cartão do funil, e a mesma pessoa pode ter outro no futuro.
begin;

create table if not exists public.crm_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position integer not null,
  -- Chance de fechar quem está nesta etapa. É o peso da previsão de vendas.
  chance integer not null default 0 check (chance between 0 and 100),
  -- Dias sem nenhum contato até o cartão ser marcado como parado.
  stale_days integer check (stale_days between 1 and 365),
  created_at timestamptz not null default now()
);
insert into public.crm_stages (name, position, chance, stale_days)
select * from (values ('Novo lead', 1, 10, 1), ('Em conversa', 2, 25, 3), ('Reunião marcada', 3, 50, 7), ('Proposta enviada', 4, 70, 4), ('Contrato', 5, 90, 5)) as start(name, position, chance, stale_days)
where not exists (select 1 from public.crm_stages);

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- Só dígitos, com 55. phone_key é o mesmo número sem o nono dígito: o WhatsApp
  -- ainda responde sem ele em parte do Brasil, e os dois são a mesma pessoa.
  phone text,
  phone_key text unique,
  email text,
  instagram text,
  business text,
  business_types text[] not null default '{}',
  city text,
  uf text,
  team text,
  revenue text,
  pains text[] not null default '{}',
  -- O formulário que criou o contato: só ele pode trocar o que a pessoa respondeu.
  form_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_deals (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.crm_contacts(id) on delete cascade,
  stage_id uuid not null references public.crm_stages(id) on delete restrict,
  -- Até onde o lead já chegou. É o que mostra em que etapa as vendas se perdem.
  furthest integer not null default 1,
  status text not null default 'aberto' check (status in ('aberto', 'ganho', 'perdido')),
  service text,
  -- Dinheiro em centavos, como no Financeiro.
  month_cents bigint not null default 0 check (month_cents >= 0),
  once_cents bigint not null default 0 check (once_cents >= 0),
  months integer check (months between 1 and 120),
  expected_on date,
  lost_reason text,
  lost_note text,
  -- Perdido pelo próprio formulário ("não era o que eu procurava").
  lost_auto boolean not null default false,
  closed_at timestamptz,
  stage_since timestamptz not null default now(),
  -- Último contato ou movimento: conta para dizer que o cartão está parado.
  touched_at timestamptz not null default now(),
  -- Vazio = ninguém abriu ainda.
  seen_at timestamptz,
  -- De onde veio na primeira vez. As regras moram em src/lib/crm/origin.ts.
  channel text not null default 'direto',
  paid boolean not null default false,
  origin jsonb not null default '{}',
  project_id uuid references public.projects(id) on delete set null,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_deals_contact_idx on public.crm_deals (contact_id);
create index if not exists crm_deals_stage_idx on public.crm_deals (stage_id);
create index if not exists crm_deals_status_idx on public.crm_deals (status, created_at desc);

-- Cada formulário preenchido no site: o que respondeu, até onde foi e de onde
-- veio. O id é o que o próprio site gera e repete a cada etapa.
create table if not exists public.crm_forms (
  id text primary key check (char_length(id) between 8 and 64),
  deal_id uuid not null references public.crm_deals(id) on delete cascade,
  version text not null default 'completa',
  state text not null default 'parcial' check (state in ('parcial', 'completo', 'desistiu')),
  step integer not null default 1,
  total integer not null default 1,
  step_id text,
  answers jsonb not null default '{}',
  channel text not null default 'direto',
  paid boolean not null default false,
  origin jsonb not null default '{}',
  page text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_forms_deal_idx on public.crm_forms (deal_id);

-- A prova da autorização (LGPD): uma linha por aceite, que nunca é alterada.
-- Fica sem ligação com o contato de propósito: apagar o lead não apaga a prova.
create table if not exists public.crm_consents (
  id uuid primary key default gen_random_uuid(),
  form_id text not null,
  name text,
  phone text,
  text text not null,
  policy text,
  policy_version text,
  accepted_at timestamptz,
  timezone text,
  place text,
  page text,
  browser text,
  ip text,
  received_at timestamptz not null default now(),
  unique (form_id, accepted_at)
);
create or replace function public.crm_consent_is_final() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'O registro de autorização não pode ser alterado.';
end $$;
drop trigger if exists crm_consents_final on public.crm_consents;
create trigger crm_consents_final before update on public.crm_consents
  for each row execute function public.crm_consent_is_final();

create table if not exists public.crm_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 30),
  color text not null default 'violet' check (color in ('violet', 'green', 'amber', 'red', 'blue', 'gray')),
  created_at timestamptz not null default now()
);
create unique index if not exists crm_tags_name_key on public.crm_tags (lower(btrim(name)));
create table if not exists public.crm_deal_tags (
  deal_id uuid not null references public.crm_deals(id) on delete cascade,
  tag_id uuid not null references public.crm_tags(id) on delete cascade,
  primary key (deal_id, tag_id)
);

-- Próximos passos: o que fazer, com quem e quando.
create table if not exists public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.crm_deals(id) on delete cascade,
  kind text not null check (kind in ('tarefa', 'whatsapp', 'ligacao', 'reuniao', 'email')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  due_on date not null,
  due_time text check (due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  done_at timestamptz,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crm_activities_deal_idx on public.crm_activities (deal_id);
create index if not exists crm_activities_open_idx on public.crm_activities (due_on) where done_at is null;

-- O histórico do negócio. A nota também mora aqui (kind = 'nota').
create table if not exists public.crm_events (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.crm_deals(id) on delete cascade,
  kind text not null,
  text text not null default '',
  data jsonb not null default '{}',
  member_id uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crm_events_deal_idx on public.crm_events (deal_id, created_at desc);

-- Conversa individual do WhatsApp da Vizantu. Grupo não entra.
create table if not exists public.crm_chats (
  id uuid primary key default gen_random_uuid(),
  jid text not null unique,
  phone text,
  phone_key text unique,
  name text,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  last_at timestamptz,
  last_text text,
  last_mine boolean not null default false,
  unread integer not null default 0,
  archived boolean not null default false,
  -- O anúncio que abriu a conversa (Clique para o WhatsApp).
  ad jsonb,
  created_at timestamptz not null default now()
);
create index if not exists crm_chats_recent_idx on public.crm_chats (last_at desc nulls last);
create index if not exists crm_chats_contact_idx on public.crm_chats (contact_id);

create table if not exists public.crm_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.crm_chats(id) on delete cascade,
  wa_id text not null unique,
  mine boolean not null,
  kind text not null default 'texto' check (kind in ('texto', 'imagem', 'video', 'audio', 'documento', 'figurinha', 'contato', 'local', 'outro', 'apagada')),
  text text not null default '',
  media jsonb,
  member_id uuid references public.members(id) on delete set null,
  sent_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists crm_messages_chat_idx on public.crm_messages (chat_id, sent_at desc);

create table if not exists public.crm_settings (
  id integer primary key default 1 check (id = 1),
  lost_reasons text[] not null default array['Achou caro', 'Sem verba para anúncio', 'Não respondeu mais', 'Fechou com outra agência', 'Não é negócio pet', 'Não era o que procurava', 'Vai deixar para depois'],
  goal_cents bigint not null default 0 check (goal_cents >= 0),
  -- Segredo que prova que a mensagem veio mesmo do serviço de WhatsApp. Cifrado.
  hook_secret text,
  hook_since timestamptz,
  hook_last_at timestamptz
);
insert into public.crm_settings (id) values (1) on conflict (id) do nothing;

alter table public.crm_stages enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_deals enable row level security;
alter table public.crm_forms enable row level security;
alter table public.crm_consents enable row level security;
alter table public.crm_tags enable row level security;
alter table public.crm_deal_tags enable row level security;
alter table public.crm_activities enable row level security;
alter table public.crm_events enable row level security;
alter table public.crm_chats enable row level security;
alter table public.crm_messages enable row level security;
alter table public.crm_settings enable row level security;

-- Recebe uma etapa do formulário do site. O mesmo lead chega várias vezes, uma
-- por etapa, às vezes duas ao mesmo tempo: a trava faz uma esperar a outra.
create or replace function public.crm_receive_form(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  form public.crm_forms;
  deal public.crm_deals;
  contact public.crm_contacts;
  person jsonb := p->'contact';
  consent jsonb := p->'consent';
  done boolean := p->>'event' = 'completo';
  gave_up boolean := p->>'event' = 'desistiu';
  was text;
  fresh boolean := false;
  own boolean;
begin
  perform pg_advisory_xact_lock(hashtext('crm_ingest'));
  select * into form from public.crm_forms where id = p->>'form_id';
  if form.id is not null then
    was := form.state;
    select * into strict deal from public.crm_deals where id = form.deal_id;
    select * into strict contact from public.crm_contacts where id = deal.contact_id;
  else
    select * into contact from public.crm_contacts where phone_key = person->>'phone_key';
    if contact.id is null then
      insert into public.crm_contacts (name, phone, phone_key, form_id)
      values (person->>'name', person->>'phone', person->>'phone_key', p->>'form_id') returning * into contact;
    end if;
    select * into deal from public.crm_deals
      where contact_id = contact.id and (status = 'aberto' or lost_auto) order by (status = 'aberto') desc, created_at desc limit 1;
    if deal.id is null then
      fresh := true;
      insert into public.crm_deals (contact_id, stage_id, channel, paid, origin)
      select contact.id, stage.id, p->>'channel', coalesce((p->>'paid')::boolean, false), coalesce(p->'origin', '{}')
        from public.crm_stages stage order by stage.position limit 1 returning * into strict deal;
    end if;
    insert into public.crm_forms (id, deal_id, version, channel, paid, origin, page)
    values (p->>'form_id', deal.id, p->>'version', p->>'channel', coalesce((p->>'paid')::boolean, false), coalesce(p->'origin', '{}'), p->>'page') returning * into form;
    insert into public.crm_events (deal_id, kind, text, data)
    values (deal.id, 'entrou', case when fresh then '' else 'de novo' end, jsonb_build_object('form_id', form.id, 'channel', p->>'channel', 'version', p->>'version'));
  end if;

  -- Quem criou o contato pode corrigir o que respondeu. Outro formulário com o
  -- mesmo número só preenche o que está vazio.
  own := contact.form_id = form.id;
  update public.crm_contacts set
    name = case when own then coalesce(person->>'name', name) else name end,
    phone = case when own and person->>'phone_key' <> phone_key and not exists (select 1 from public.crm_contacts other where other.phone_key = person->>'phone_key') then person->>'phone' else phone end,
    phone_key = case when own and person->>'phone_key' <> phone_key and not exists (select 1 from public.crm_contacts other where other.phone_key = person->>'phone_key') then person->>'phone_key' else phone_key end,
    email = case when own then coalesce(person->>'email', email) else coalesce(email, person->>'email') end,
    business = case when own then coalesce(person->>'business', business) else coalesce(business, person->>'business') end,
    city = case when own then coalesce(person->>'city', city) else coalesce(city, person->>'city') end,
    uf = case when own then coalesce(person->>'uf', uf) else coalesce(uf, person->>'uf') end,
    team = case when own then coalesce(person->>'team', team) else coalesce(team, person->>'team') end,
    revenue = case when own then coalesce(person->>'revenue', revenue) else coalesce(revenue, person->>'revenue') end,
    business_types = case when jsonb_array_length(coalesce(person->'types', '[]')) > 0 and (own or business_types = '{}') then array(select jsonb_array_elements_text(person->'types')) else business_types end,
    pains = case when jsonb_array_length(coalesce(person->'pains', '[]')) > 0 and (own or pains = '{}') then array(select jsonb_array_elements_text(person->'pains')) else pains end,
    updated_at = now()
  where id = contact.id;

  update public.crm_forms set
    step = greatest(step, (p->>'step')::integer), total = (p->>'total')::integer,
    step_id = case when (p->>'step')::integer >= step then p->>'step_id' else step_id end,
    state = case when done or state = 'completo' then 'completo' when gave_up then 'desistiu' else state end,
    answers = answers || coalesce(p->'answers', '{}'), updated_at = now()
  where id = form.id;

  if done and was is distinct from 'completo' then
    insert into public.crm_events (deal_id, kind, data) values (deal.id, 'formulario', jsonb_build_object('form_id', form.id));
  end if;
  if gave_up and deal.status = 'aberto' and deal.seen_at is null and deal.created_by is null then
    update public.crm_deals set status = 'perdido', lost_auto = true, lost_reason = 'Não era o que procurava', closed_at = now(), touched_at = now(), updated_at = now() where id = deal.id;
    insert into public.crm_events (deal_id, kind, text, data) values (deal.id, 'perdeu', 'Não era o que procurava', '{"auto": true}');
  elsif deal.lost_auto and not gave_up then
    update public.crm_deals set status = 'aberto', lost_auto = false, lost_reason = null, closed_at = null, seen_at = null, stage_since = now(), touched_at = now(), updated_at = now() where id = deal.id;
    insert into public.crm_events (deal_id, kind) values (deal.id, 'reabriu');
  else
    update public.crm_deals set touched_at = now(), updated_at = now(), seen_at = case when done and was is distinct from 'completo' then null else seen_at end where id = deal.id;
  end if;

  insert into public.crm_consents (form_id, name, phone, text, policy, policy_version, accepted_at, timezone, place, page, browser, ip)
  values (form.id, person->>'name', person->>'phone', consent->>'text', consent->>'policy', consent->>'policy_version', (consent->>'accepted_at')::timestamptz, consent->>'timezone', consent->>'place', consent->>'page', consent->>'browser', p->>'ip')
  on conflict (form_id, accepted_at) do nothing;

  -- Se essa pessoa já conversou no WhatsApp, a conversa passa a ser deste lead.
  update public.crm_chats set contact_id = contact.id where contact_id is null and phone_key = person->>'phone_key';
  return jsonb_build_object('deal_id', deal.id, 'fresh', fresh);
end $$;

-- Recebe uma mensagem do WhatsApp, a mesma por qualquer caminho (aviso do
-- serviço, histórico ou o envio feito aqui). Repetida não entra duas vezes.
create or replace function public.crm_receive_message(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  chat public.crm_chats;
  at timestamptz := (p->>'sent_at')::timestamptz;
  mine boolean := (p->>'mine')::boolean;
  past boolean := coalesce((p->>'past')::boolean, false);
  who uuid;
  added uuid;
begin
  perform pg_advisory_xact_lock(hashtext('crm_ingest'));
  select * into chat from public.crm_chats where jid = p->>'jid' or phone_key = p->>'phone_key' order by (phone_key = p->>'phone_key') desc nulls last limit 1;
  if chat.id is null then
    insert into public.crm_chats (jid, phone, phone_key) values (p->>'jid', p->>'phone', p->>'phone_key') returning * into chat;
  elsif chat.phone_key is null and p->>'phone_key' is not null then
    update public.crm_chats set phone = p->>'phone', phone_key = p->>'phone_key' where id = chat.id returning * into chat;
  end if;
  who := chat.contact_id;
  if who is null and chat.phone_key is not null then
    select id into who from public.crm_contacts where phone_key = chat.phone_key;
  end if;

  insert into public.crm_messages (chat_id, wa_id, mine, kind, text, media, member_id, sent_at)
  values (chat.id, p->>'wa_id', mine, p->>'kind', coalesce(p->>'text', ''), nullif(p->'media', 'null'), (p->>'member_id')::uuid, at)
  on conflict (wa_id) do nothing returning id into added;

  update public.crm_chats set
    contact_id = who,
    name = case when not mine and nullif(p->>'name', '') is not null then p->>'name' else name end,
    ad = coalesce(ad, nullif(p->'ad', 'null')),
    last_text = case when added is not null and (last_at is null or at >= last_at) then p->>'preview' else last_text end,
    last_mine = case when added is not null and (last_at is null or at >= last_at) then mine else last_mine end,
    unread = case when added is null or past then unread when mine then 0 else unread + 1 end,
    archived = case when added is not null and not mine and not past then false else archived end,
    last_at = case when added is not null then greatest(coalesce(last_at, at), at) else last_at end
  where id = chat.id;

  if added is not null and who is not null then
    update public.crm_deals set touched_at = greatest(touched_at, at) where contact_id = who and status = 'aberto';
  end if;
  return jsonb_build_object('chat_id', chat.id, 'added', added is not null);
end $$;

do $$
begin
  revoke all on function public.crm_receive_form(jsonb), public.crm_receive_message(jsonb), public.crm_consent_is_final() from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.crm_receive_form(jsonb), public.crm_receive_message(jsonb), public.crm_consent_is_final() from anon, authenticated;
    revoke all on public.crm_stages, public.crm_contacts, public.crm_deals, public.crm_forms, public.crm_consents, public.crm_tags, public.crm_deal_tags, public.crm_activities, public.crm_events, public.crm_chats, public.crm_messages, public.crm_settings from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_receive_form(jsonb), public.crm_receive_message(jsonb) to service_role;
    grant all on public.crm_stages, public.crm_contacts, public.crm_deals, public.crm_forms, public.crm_consents, public.crm_tags, public.crm_deal_tags, public.crm_activities, public.crm_events, public.crm_chats, public.crm_messages, public.crm_settings to service_role;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
