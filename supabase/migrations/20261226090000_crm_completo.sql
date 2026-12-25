-- CRM completo: responsável, cara das etapas e das etiquetas, mídia guardada,
-- nota interna, resposta citada, reação, recibo, mensagem agendada e resposta
-- rápida. Só acrescenta em tabelas crm_*: o sistema antigo não usa nenhuma.
begin;

alter table public.crm_stages add column if not exists color text;
alter table public.crm_stages add column if not exists icon text;
update public.crm_stages set
  color = (array['violet', 'blue', 'amber', 'orange', 'green', 'pink', 'teal', 'gray'])[1 + (position - 1) % 8],
  icon = case
    when name ~* 'reuni|visita|call' then 'reuniao' when name ~* 'proposta|or[cç]amento' then 'proposta' when name ~* 'contrato|assin' then 'contrato'
    when name ~* 'conversa|contato|whats' then 'conversa' when position = 1 then 'entrada' else 'etapa' end
where color is null;
alter table public.crm_stages alter column color set default 'violet';
alter table public.crm_stages alter column icon set default 'etapa';

alter table public.crm_tags add column if not exists icon text not null default 'etiqueta';
alter table public.crm_tags drop constraint if exists crm_tags_color_check;
alter table public.crm_tags add constraint crm_tags_color_check
  check (color in ('violet', 'green', 'amber', 'red', 'blue', 'gray', 'pink', 'teal', 'orange', 'brown'));

-- Quem cuida do lead. Quem cadastrou à mão já era o responsável na prática.
alter table public.crm_deals add column if not exists owner_id uuid references public.members(id) on delete set null;
update public.crm_deals set owner_id = created_by where owner_id is null and created_by is not null;
create index if not exists crm_deals_owner_idx on public.crm_deals (owner_id);
-- O lead que chega sozinho (site, anúncio) já nasce com alguém.
alter table public.crm_settings add column if not exists default_owner_id uuid references public.members(id) on delete set null;
create or replace function public.crm_deal_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is null then
    select default_owner_id into new.owner_id from public.crm_settings where id = 1;
  end if;
  return new;
end $$;
drop trigger if exists crm_deals_owner on public.crm_deals;
create trigger crm_deals_owner before insert on public.crm_deals
  for each row execute function public.crm_deal_owner();

alter table public.crm_chats add column if not exists pinned boolean not null default false;
-- A foto do perfil, guardada aqui porque o endereço do WhatsApp vence.
alter table public.crm_chats add column if not exists photo_path text;
alter table public.crm_chats add column if not exists photo_at timestamptz;

alter table public.crm_messages drop constraint if exists crm_messages_kind_check;
alter table public.crm_messages add constraint crm_messages_kind_check
  check (kind in ('texto', 'imagem', 'video', 'audio', 'documento', 'figurinha', 'contato', 'local', 'outro', 'apagada', 'nota'));
-- { wa_id, kind, text }: a mensagem que esta responde.
alter table public.crm_messages add column if not exists quoted jsonb;
-- { me: "👍", them: "❤️" }: conversa é de duas pessoas, cada uma tem uma reação.
alter table public.crm_messages add column if not exists reactions jsonb not null default '{}';
alter table public.crm_messages add column if not exists receipt text check (receipt in ('entregue', 'lida'));
alter table public.crm_messages add column if not exists edited boolean not null default false;
-- O serviço guarda o arquivo por até 72 horas. Aqui ele fica.
alter table public.crm_messages add column if not exists file_path text;

create table if not exists public.crm_scheduled (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.crm_chats(id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 4000),
  send_at timestamptz not null,
  state text not null default 'agendada' check (state in ('agendada', 'enviando', 'enviada', 'falhou', 'cancelada')),
  -- Se a pessoa responder antes, a mensagem perde o sentido e não sai.
  unless_reply boolean not null default true,
  problem text,
  member_id uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_scheduled_due_idx on public.crm_scheduled (send_at) where state in ('agendada', 'enviando');
create index if not exists crm_scheduled_chat_idx on public.crm_scheduled (chat_id);

create table if not exists public.crm_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 40),
  text text not null check (char_length(btrim(text)) between 1 and 4000),
  created_at timestamptz not null default now()
);

alter table public.crm_scheduled enable row level security;
alter table public.crm_replies enable row level security;

-- A mesma função de antes, guardando também a mensagem citada e o arquivo.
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

  insert into public.crm_messages (chat_id, wa_id, mine, kind, text, media, member_id, sent_at, quoted, file_path)
  values (chat.id, p->>'wa_id', mine, p->>'kind', coalesce(p->>'text', ''), nullif(p->'media', 'null'), (p->>'member_id')::uuid, at, nullif(p->'quoted', 'null'), p->>'file_path')
  on conflict (wa_id) do nothing returning id into added;

  -- O aviso do serviço pode chegar antes de o envio terminar de ser guardado:
  -- quem mandou e o arquivo só este sistema sabe.
  if added is null and p->>'member_id' is not null then
    update public.crm_messages set member_id = (p->>'member_id')::uuid, file_path = coalesce(file_path, p->>'file_path') where wa_id = p->>'wa_id' and member_id is null;
  end if;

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

  if added is not null and not mine and not past then
    update public.crm_scheduled set state = 'cancelada', problem = 'A pessoa respondeu antes', updated_at = now()
      where chat_id = chat.id and state = 'agendada' and unless_reply and created_at < at;
  end if;
  if added is not null and who is not null then
    update public.crm_deals set touched_at = greatest(touched_at, at) where contact_id = who and status = 'aberto';
  end if;
  return jsonb_build_object('chat_id', chat.id, 'added', added is not null, 'id', added);
end $$;

do $$
begin
  revoke all on function public.crm_receive_message(jsonb), public.crm_deal_owner() from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.crm_receive_message(jsonb), public.crm_deal_owner() from anon, authenticated;
    revoke all on public.crm_scheduled, public.crm_replies from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_receive_message(jsonb) to service_role;
    grant all on public.crm_scheduled, public.crm_replies to service_role;
  end if;
  -- Foto, áudio e documento de cliente: área privada, só o servidor abre.
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit) values ('crm-midia', 'crm-midia', false, 26214400) on conflict (id) do nothing;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
