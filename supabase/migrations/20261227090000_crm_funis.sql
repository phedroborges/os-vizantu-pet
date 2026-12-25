-- CRM em dois funis ligados: Aquisição (com Reativação) e Recorrência
-- (Pós-venda → Relacionamento → Oferta de novos produtos → Possível recompra).
-- Só acrescenta colunas e linhas em tabelas crm_* que já existem.
begin;

alter table public.crm_stages
  add column if not exists funnel text not null default 'aquisicao';
alter table public.crm_stages drop constraint if exists crm_stages_funnel_check;
alter table public.crm_stages add constraint crm_stages_funnel_check
  check (funnel in ('aquisicao', 'recorrencia'));
create index if not exists crm_stages_funnel_pos_idx on public.crm_stages (funnel, position);

alter table public.crm_deals
  add column if not exists funnel text not null default 'aquisicao';
alter table public.crm_deals drop constraint if exists crm_deals_funnel_check;
alter table public.crm_deals add constraint crm_deals_funnel_check
  check (funnel in ('aquisicao', 'recorrencia'));
create index if not exists crm_deals_funnel_status_idx on public.crm_deals (funnel, status, created_at desc);

-- Garante a etapa "Reativação" no funil de Aquisição (posição 2, logo após a
-- entrada de novos leads) e cria as etapas iniciais do funil de Recorrência.
do $$
declare
  v_pos integer;
begin
  if not exists (
    select 1 from public.crm_stages
    where funnel = 'aquisicao' and name ~* 'reativa'
  ) then
    if exists (select 1 from public.crm_stages where funnel = 'aquisicao') then
      update public.crm_stages set position = position + 1 where funnel = 'aquisicao' and position >= 2;
      update public.crm_deals set furthest = furthest + 1 where funnel = 'aquisicao' and furthest >= 2;
      v_pos := 2;
    else
      v_pos := 1;
    end if;
    insert into public.crm_stages (funnel, name, position, chance, stale_days, color, icon)
    values ('aquisicao', 'Reativação', v_pos, 20, 5, 'orange', 'espera');
  end if;

  if not exists (select 1 from public.crm_stages where funnel = 'recorrencia') then
    insert into public.crm_stages (funnel, name, position, chance, stale_days, color, icon)
    values
      ('recorrencia', 'Pós-venda', 1, 30, 7, 'green', 'foguete'),
      ('recorrencia', 'Relacionamento', 2, 45, 15, 'teal', 'conversa'),
      ('recorrencia', 'Oferta de novos produtos', 3, 65, 7, 'violet', 'proposta'),
      ('recorrencia', 'Possível recompra', 4, 85, 5, 'amber', 'negociacao');
  end if;
end $$;

-- Mantém o funil de cada negócio coerente com a etapa em que ele está.
update public.crm_deals d
set funnel = s.funnel
from public.crm_stages s
where d.stage_id = s.id and d.funnel is distinct from s.funnel;

-- Formulário do site: quem está em aberto, em qualquer funil, continua no mesmo
-- negócio. O resto entra na Aquisição.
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
      where contact_id = contact.id and (status = 'aberto' or lost_auto)
      order by (status = 'aberto') desc, created_at desc limit 1;
    if deal.id is null then
      fresh := true;
      insert into public.crm_deals (contact_id, funnel, stage_id, furthest, channel, paid, origin)
      select contact.id, 'aquisicao', stage.id, stage.position, p->>'channel', coalesce((p->>'paid')::boolean, false), coalesce(p->'origin', '{}')
        from public.crm_stages stage where stage.funnel = 'aquisicao'
        -- Quem já foi cliente volta por Reativação, se a etapa existir.
        order by (stage.name ~* 'reativa' and exists (select 1 from public.crm_deals old where old.contact_id = contact.id and old.status = 'ganho')) desc, stage.position limit 1 returning * into strict deal;
    end if;
    insert into public.crm_forms (id, deal_id, version, channel, paid, origin, page)
    values (p->>'form_id', deal.id, p->>'version', p->>'channel', coalesce((p->>'paid')::boolean, false), coalesce(p->'origin', '{}'), p->>'page') returning * into form;
    insert into public.crm_events (deal_id, kind, text, data)
    values (deal.id, 'entrou', case when fresh then '' else 'de novo' end, jsonb_build_object('form_id', form.id, 'channel', p->>'channel', 'version', p->>'version'));
  end if;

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
  if gave_up and deal.funnel = 'aquisicao' and deal.status = 'aberto' and deal.seen_at is null and deal.created_by is null then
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

  update public.crm_chats set contact_id = contact.id where contact_id is null and phone_key = person->>'phone_key';
  return jsonb_build_object('deal_id', deal.id, 'fresh', fresh);
end $$;

-- Quem já tinha comprado antes dos dois funis entra no Pós-venda.
with vendidos as (
  select distinct on (d.contact_id) d.*
  from public.crm_deals d
  where d.status = 'ganho'
    and not exists (select 1 from public.crm_deals o where o.contact_id = d.contact_id and (o.status = 'aberto' or o.funnel = 'recorrencia'))
  order by d.contact_id, d.closed_at desc nulls last, d.created_at desc
), novos as (
  insert into public.crm_deals (contact_id, funnel, stage_id, service, month_cents, months, channel, paid, origin, project_id, owner_id, created_by, seen_at)
  select v.contact_id, 'recorrencia', s.id, v.service, v.month_cents, v.months, v.channel, v.paid, v.origin, v.project_id, v.owner_id, v.created_by, now()
  from vendidos v
  cross join (select id from public.crm_stages where funnel = 'recorrencia' order by position limit 1) s
  returning id, contact_id
)
insert into public.crm_events (deal_id, kind, text, data)
select n.id, 'entrou', 'Cliente ativo · Pós-venda', jsonb_build_object('funnel', 'recorrencia', 'fromDealId', v.id)
from novos n join vendidos v on v.contact_id = n.contact_id;

do $$
begin
  revoke all on function public.crm_receive_form(jsonb) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.crm_receive_form(jsonb) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_receive_form(jsonb) to service_role;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
