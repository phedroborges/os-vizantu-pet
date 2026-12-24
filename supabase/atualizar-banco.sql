-- Atualização do banco para o Vizantu OS conviver com o Vizantu Tarefas.
-- Rode inteiro, uma vez, no SQL Editor do Supabase, depois de um backup.
-- Só acrescenta: não apaga nem altera nenhum dado. Se uma parte falhar, nada é gravado.
begin;
-- Se alguém estiver usando a tabela, desiste em 5 segundos em vez de travar o sistema.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ======== 20261223150000_plano_organico_e_pago.sql ========
-- Cada cliente tem até dois planos por mês: o orgânico e o de tráfego pago.
-- O orgânico continua nascendo sozinho; o pago é criado por quem planeja.
-- Campanhas seguem sem mês e sem limite.

alter table public.plans
  add column if not exists track text not null default 'organic'
    check (track in ('organic', 'paid'));
drop index if exists public.plans_project_period_month_key;
create unique index if not exists plans_project_period_month_track_key
  on public.plans (project_id, period_month, track) where period_month is not null;

create or replace function public.ensure_monthly_plan(p_project uuid, p_month text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare result uuid;
begin
  insert into public.plans (project_id, title, kind, status, source, period_month, track)
  select id, name || ' | ' || substr(p_month, 6, 2) || '/' || substr(p_month, 3, 2),
    'content', 'draft', 'native', p_month, 'organic' from public.projects where id = p_project
  on conflict (project_id, period_month, track) where period_month is not null do nothing;
  select id into strict result from public.plans
    where project_id = p_project and period_month = p_month and track = 'organic';
  return result;
end $$;
revoke all on function public.ensure_monthly_plan(uuid, text) from public;
grant execute on function public.ensure_monthly_plan(uuid, text) to service_role;

-- Pacote que o próprio cliente produz: ninguém da equipe é responsável, e isso
-- é diferente de "ainda sem responsável".
alter table public.plan_captacoes
  add column if not exists client_produces boolean not null default false;
alter table public.tasks drop constraint if exists tasks_assignee_source_check;
alter table public.tasks
  add constraint tasks_assignee_source_check check (assignee_source in ('manual', 'captacao', 'cliente'));

-- O que o cliente produz não entra na fila da Erika ao ficar pronto para criação.
drop trigger if exists task_assign_creation_to_erika on public.tasks;
create trigger task_assign_creation_to_erika
before insert or update of status on public.tasks
for each row when (new.assignee_source is distinct from 'cliente')
execute function public.assign_creation_to_erika();

-- ======== 20261223160000_temas_do_pacote.sql ========
-- O pacote pronto pode nascer com o tema de cada conteúdo. Sem tema, o nome
-- continua sendo o formato numerado. A assinatura antiga sai para não haver
-- duas funções com o mesmo nome; quem chama sem p_names continua funcionando.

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

-- ======== 20261223170000_pessoas_que_aprovam.sql ========
-- Quem responde pelo cliente. O link é um só, vai no grupo: na primeira vez a
-- pessoa escreve o nome, nas próximas ela só toca nele, em qualquer aparelho.

create table if not exists public.client_reviewers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index if not exists client_reviewers_project_name_idx on public.client_reviewers (project_id, lower(name));
alter table public.client_reviewers enable row level security;

-- Quem já respondeu antes entra na lista sem precisar se apresentar de novo.
insert into public.client_reviewers (project_id, name, created_at)
select t.project_id, btrim(r.reviewer_name), min(r.created_at)
from public.plan_approval_responses r
join public.tasks t on t.id = r.task_id
where t.project_id is not null
  and char_length(btrim(r.reviewer_name)) between 1 and 60
  and lower(btrim(r.reviewer_name)) <> 'cliente'
  and r.reviewer_name not ilike 'aprova__o autom_tica%'
group by t.project_id, btrim(r.reviewer_name)
on conflict do nothing;

-- ======== 20261224100000_cadastro_que_vira_contrato.sql ========
-- O cadastro do projeto passa a ter o que o contrato precisa, e guarda onde a
-- pessoa parou para continuar depois.

alter table public.project_profiles add column if not exists representante_nome text;
alter table public.project_profiles add column if not exists representante_cpf text;

-- Nulo quer dizer pronto: todos os projetos que já existem ficam como estão.
alter table public.projects add column if not exists setup_step text;
alter table public.projects drop constraint if exists projects_setup_step_check;
alter table public.projects add constraint projects_setup_step_check
  check (setup_step is null or setup_step in ('dados', 'servico', 'contrato', 'projeto'));

-- ======== 20261224110000_base_de_conhecimento.sql ========
-- A base de conhecimento que as IAs leem. As regras moram em
-- src/lib/knowledge/model.ts. Só o servidor lê e escreve (RLS ligado, sem
-- política), como no resto do app.

-- Documento que já existia continua só do dono (shared = false): até aqui
-- ninguém mais abria a base, e liberar sem ele olhar mostraria o que não devia.
alter table public.knowledge_docs
  add column if not exists area text not null default 'vizantu' check (area in ('vizantu', 'pet')),
  add column if not exists topic text not null default 'processos',
  add column if not exists shared boolean not null default false;

-- Aprendizado: frase curta que alguém, uma IA ou o próprio sistema sugere e que
-- só vale depois de aprovada. source_key impede a mesma sugestão de voltar.
create table if not exists public.knowledge_learnings (
  id uuid primary key default gen_random_uuid(),
  area text not null check (area in ('vizantu', 'pet', 'cliente')),
  project_id uuid references public.projects(id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 3 and 600),
  status text not null default 'pendente' check (status in ('pendente', 'valendo', 'recusado')),
  source text not null check (source in ('equipe', 'ia', 'aprovacao')),
  origin text not null default '',
  source_key text unique,
  connection_id uuid,
  created_by uuid references public.members(id) on delete set null,
  decided_by uuid references public.members(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint knowledge_learnings_cliente check ((area = 'cliente') = (project_id is not null))
);
create index if not exists knowledge_learnings_project_idx on public.knowledge_learnings (project_id);
create index if not exists knowledge_learnings_status_idx on public.knowledge_learnings (status);
alter table public.knowledge_learnings enable row level security;

-- Conexão de uma IA de fora. A chave aparece uma vez na criação; aqui fica só o
-- resumo dela (SHA-256). Ela enxerga o que a pessoa dona da conexão enxerga.
create table if not exists public.ai_connections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  provider text not null check (provider in ('claude', 'chatgpt', 'outra')),
  member_id uuid not null references public.members(id) on delete cascade,
  key_hash text not null unique,
  key_hint text not null,
  can_suggest boolean not null default true,
  active boolean not null default true,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.ai_connections enable row level security;

create table if not exists public.ai_access_log (
  id bigint generated always as identity primary key,
  connection_id uuid not null references public.ai_connections(id) on delete cascade,
  action text not null check (action in ('listou', 'leu', 'buscou', 'sugeriu')),
  detail text not null default '',
  project_id uuid references public.projects(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ai_access_log_recent_idx on public.ai_access_log (created_at desc);
alter table public.ai_access_log enable row level security;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'knowledge_learnings_connection_fk') then
    alter table public.knowledge_learnings add constraint knowledge_learnings_connection_fk
      foreign key (connection_id) references public.ai_connections(id) on delete set null;
  end if;
end $$;

-- ======== 20261224140000_mcp_completo.sql ========
-- Expande as conexões de IA para o MCP completo: permissão de escrita em
-- demandas, suporte ao Gemini e registro das novas ações executadas pela IA.

alter table public.ai_connections
  add column if not exists can_write boolean not null default true;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_connections'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%provider%'
  loop
    execute format('alter table public.ai_connections drop constraint %I', constraint_name);
  end loop;

  alter table public.ai_connections
    add constraint ai_connections_provider_check
    check (provider in ('claude', 'chatgpt', 'gemini', 'outra'));
end $$;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_access_log'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%action%'
  loop
    execute format('alter table public.ai_access_log drop constraint %I', constraint_name);
  end loop;

  alter table public.ai_access_log
    add constraint ai_access_log_action_check
    check (action in ('listou', 'leu', 'buscou', 'sugeriu', 'criou', 'editou', 'apagou', 'comentou', 'financeiro', 'prompt'));
end $$;

commit;
-- Avisa a API do Supabase que há tabelas novas.
notify pgrst, 'reload schema';
