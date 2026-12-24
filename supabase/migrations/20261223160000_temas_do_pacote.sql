-- O pacote pronto pode nascer com o tema de cada conteúdo. Sem tema, o nome
-- continua sendo o formato numerado. A assinatura antiga sai para não haver
-- duas funções com o mesmo nome; quem chama sem p_names continua funcionando.
begin;

drop function if exists public.create_ready_package(uuid, text, text, integer, uuid, uuid, uuid, uuid);
create or replace function public.create_ready_package(
  p_plan uuid, p_label text, p_kind text, p_count integer, p_format uuid,
  p_editor uuid default null, p_recorder uuid default null, p_actor uuid default null,
  p_names text[] default null
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare target public.plans; package_id uuid; format_name text; created timestamptz := now();
begin
  select * into strict target from public.plans where id = p_plan;
  if target.kind <> 'content' or target.status in ('archived', 'completed')
    or target.period_month < to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM') then
    raise exception 'Escolha um plano de conteúdo em andamento.';
  end if;
  if coalesce(cardinality(p_names), 0) > p_count then
    raise exception 'Há mais temas que conteúdos.';
  end if;
  if p_count < 1 or p_count > 30 or p_kind not in ('capture', 'creation') or length(trim(p_label)) = 0 then
    raise exception 'Pacote inválido.';
  end if;
  select label into strict format_name from public.tags where id = p_format and kind = 'formato';
  insert into public.plan_captacoes (plan_id, label, package_kind, sequence_order, editing_assignee_id, recording_assignee_id)
  values (p_plan, trim(p_label), p_kind,
    (select coalesce(max(sequence_order), -1) + 1 from public.plan_captacoes where plan_id = p_plan),
    p_editor, case when p_kind = 'capture' then p_recorder else null end) returning id into package_id;
  insert into public.tasks (project_id, plan_id, captacao_id, name, kind, status, lists,
    format_tag_ids, assignee_id, assignee_source, sequence_order, status_history, comments, created_at, updated_at)
  select target.project_id, p_plan, package_id, item.name,
    'conteudo', 'rascunho', array['estrategica'], array[p_format], p_editor, 'captacao', n - 1,
    jsonb_build_array(jsonb_build_object('status', 'rascunho', 'enteredAt', created, 'exitedAt', null, 'assigneeId', p_editor)),
    case when p_actor is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(), 'author', 'Sistema', 'authorMemberId', p_actor, 'text', '', 'createdAt', created,
      'kind', 'activity', 'fieldKey', 'created', 'oldValue', null, 'newValue', item.name)) end,
    created, created from generate_series(1, p_count) n
    cross join lateral (select coalesce(nullif(trim(p_names[n]), ''), format_name || ' ' || n || ' · ' || trim(p_label)) as name) item;
  return package_id;
end $$;
revoke all on function public.create_ready_package(uuid, text, text, integer, uuid, uuid, uuid, uuid, text[]) from public;
grant execute on function public.create_ready_package(uuid, text, text, integer, uuid, uuid, uuid, uuid, text[]) to service_role;

commit;
