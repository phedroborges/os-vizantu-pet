-- Grupos do WhatsApp nas Conversas do CRM. Só acrescenta: nada que já existe
-- muda de lugar, e o sistema antigo não lê estas tabelas.
begin;

alter table public.crm_chats add column if not exists is_group boolean not null default false;
-- No grupo cada mensagem tem o seu autor. O código dele (jid) é o que o
-- WhatsApp pede para responder, reagir e marcar como lida.
alter table public.crm_messages add column if not exists author_jid text;
alter table public.crm_messages add column if not exists author_name text;
alter table public.crm_messages add column if not exists author_phone text;

-- A mesma função de antes, sabendo o que é grupo e quem escreveu.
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
    insert into public.crm_chats (jid, phone, phone_key, is_group) values (p->>'jid', p->>'phone', p->>'phone_key', coalesce((p->>'group')::boolean, false)) returning * into chat;
  elsif chat.phone_key is null and p->>'phone_key' is not null then
    update public.crm_chats set phone = p->>'phone', phone_key = p->>'phone_key' where id = chat.id returning * into chat;
  end if;
  who := chat.contact_id;
  if who is null and chat.phone_key is not null then
    select id into who from public.crm_contacts where phone_key = chat.phone_key;
  end if;

  insert into public.crm_messages (chat_id, wa_id, mine, kind, text, media, member_id, sent_at, quoted, file_path, author_jid, author_name, author_phone)
  values (chat.id, p->>'wa_id', mine, p->>'kind', coalesce(p->>'text', ''), nullif(p->'media', 'null'), (p->>'member_id')::uuid, at, nullif(p->'quoted', 'null'), p->>'file_path', p#>>'{author,jid}', p#>>'{author,name}', p#>>'{author,phone}')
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
    -- Grupo arquivado continua arquivado: quem arquiva não quer o barulho dele.
    archived = case when added is not null and not mine and not past and not is_group then false else archived end,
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

commit;
notify pgrst, 'reload schema';
