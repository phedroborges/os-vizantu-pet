-- A base de conhecimento que as IAs leem. As regras moram em
-- src/lib/knowledge/model.ts. Só o servidor lê e escreve (RLS ligado, sem
-- política), como no resto do app.
begin;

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

commit;
