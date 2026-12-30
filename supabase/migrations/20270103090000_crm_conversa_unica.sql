-- Uma pessoa, uma conversa. O WhatsApp às vezes manda a mesma pessoa só com um
-- código interno (@lid), sem o número. O código passa a ficar guardado na
-- conversa, e a que nasceu separada volta para a certa. O sistema antigo não lê
-- estas tabelas.
begin;

alter table public.crm_chats add column if not exists lid text;
update public.crm_chats set lid = jid where jid like '%@lid' and lid is null;
create unique index if not exists crm_chats_lid_idx on public.crm_chats (lid);

-- Passa tudo de uma conversa para a outra. Nenhuma mensagem se perde.
create or replace function public.crm_join_chats(keep uuid, gone uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  old public.crm_chats;
begin
  if keep = gone then return; end if;
  update public.crm_messages set chat_id = keep where chat_id = gone;
  update public.crm_scheduled set chat_id = keep where chat_id = gone;
  delete from public.crm_chats where id = gone returning * into old;
  if old.id is null then return; end if;
  update public.crm_chats c set
    lid = coalesce(c.lid, old.lid),
    name = coalesce(c.name, old.name),
    contact_id = coalesce(c.contact_id, old.contact_id),
    ad = coalesce(c.ad, old.ad),
    unread = c.unread + old.unread,
    pinned = c.pinned or old.pinned,
    archived = c.archived and old.archived,
    last_text = case when c.last_at is null or old.last_at > c.last_at then old.last_text else c.last_text end,
    last_mine = case when c.last_at is null or old.last_at > c.last_at then old.last_mine else c.last_mine end,
    last_at = greatest(c.last_at, old.last_at)
  where c.id = keep;
end $$;

-- A mesma função de antes. Só muda o jeito de achar a conversa.
create or replace function public.crm_receive_message(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  chat public.crm_chats;
  twin public.crm_chats;
  code text := coalesce(p->>'lid', case when p->>'jid' like '%@lid' then p->>'jid' end);
  at timestamptz := (p->>'sent_at')::timestamptz;
  mine boolean := (p->>'mine')::boolean;
  past boolean := coalesce((p->>'past')::boolean, false);
  who uuid;
  added uuid;
begin
  perform pg_advisory_xact_lock(hashtext('crm_ingest'));
  select * into chat from public.crm_chats where phone_key = p->>'phone_key';
  select * into twin from public.crm_chats where lid = code or jid = p->>'jid' order by (lid = code) desc nulls last limit 1;
  -- Só com o código, a mensagem respondida diz de quem é a conversa. Resposta no
  -- particular a uma mensagem de grupo não conta.
  if chat.id is null and code is not null and twin.phone_key is null then
    select c.* into chat from public.crm_messages m join public.crm_chats c on c.id = m.chat_id
      where m.wa_id = p#>>'{quoted,wa_id}' and not c.is_group and c.phone_key is not null and (c.lid is null or c.lid = code);
  end if;
  if chat.id is null then
    chat := twin;
  elsif twin.id is not null and twin.id <> chat.id and twin.phone_key is null
    and (twin.contact_id is null or chat.contact_id is null or twin.contact_id = chat.contact_id) then
    perform public.crm_join_chats(chat.id, twin.id);
    select * into chat from public.crm_chats where id = chat.id;
  end if;
  if chat.id is null then
    insert into public.crm_chats (jid, lid, phone, phone_key, is_group) values (p->>'jid', code, p->>'phone', p->>'phone_key', coalesce((p->>'group')::boolean, false)) returning * into chat;
  elsif chat.phone_key is null and p->>'phone_key' is not null then
    update public.crm_chats set phone = p->>'phone', phone_key = p->>'phone_key' where id = chat.id returning * into chat;
  end if;
  if chat.lid is null and code is not null and not exists (select 1 from public.crm_chats where lid = code) then
    update public.crm_chats set lid = code where id = chat.id returning * into chat;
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

-- As que já estão separadas: a mensagem respondida mostra a conversa certa.
do $$
declare
  pair record;
begin
  for pair in
    select g.id gone, (array_agg(distinct k.id))[1] keep
    from public.crm_chats g
    join public.crm_messages m on m.chat_id = g.id
    join public.crm_messages q on q.wa_id = m.quoted->>'wa_id'
    join public.crm_chats k on k.id = q.chat_id
    where g.lid is not null and g.phone_key is null and not g.is_group
      and k.phone_key is not null and not k.is_group and (k.lid is null or k.lid = g.lid)
      and (g.contact_id is null or k.contact_id is null or g.contact_id = k.contact_id)
    group by g.id having count(distinct k.id) = 1
  loop
    -- Duas repetidas da mesma pessoa: a segunda espera a próxima mensagem.
    if exists (select 1 from public.crm_chats where id = pair.keep and lid is null) then
      perform public.crm_join_chats(pair.keep, pair.gone);
    end if;
  end loop;
end $$;

do $$
begin
  revoke all on function public.crm_join_chats(uuid, uuid) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.crm_join_chats(uuid, uuid) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_join_chats(uuid, uuid) to service_role;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
