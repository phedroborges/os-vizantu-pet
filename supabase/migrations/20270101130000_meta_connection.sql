-- A conta da Meta que o dono conectou uma vez, para o sistema ler os anúncios de
-- todos os projetos. A chave entra cifrada (CREDENTIALS_KEY do servidor).
-- Só o servidor lê e escreve (RLS ligado, sem política), como no resto do app.

create table if not exists public.meta_connection (
  id smallint primary key default 1 check (id = 1),
  name text not null default '',
  access_token text not null,
  expires_at timestamptz not null,
  connected_at timestamptz not null default now()
);
alter table public.meta_connection enable row level security;

-- A conta de anúncios de cada projeto.
create table if not exists public.project_ad_account (
  project_id uuid primary key references public.projects(id) on delete cascade,
  account_id text not null check (account_id ~ '^[0-9]+$'),
  account_name text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.project_ad_account enable row level security;

-- Os números de um mês, para a tela abrir na hora e a Meta não ser chamada a cada visita.
create table if not exists public.project_traffic (
  project_id uuid not null references public.projects(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  account_id text not null,
  rules smallint not null,
  read_at timestamptz not null,
  data jsonb not null,
  primary key (project_id, month)
);
alter table public.project_traffic enable row level security;
notify pgrst, 'reload schema';
