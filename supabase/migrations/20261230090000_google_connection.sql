-- A conta do Google que o dono conectou uma vez, para o sistema inteiro ler os
-- drives compartilhados. A permissão entra cifrada (CREDENTIALS_KEY do servidor).
-- Só o servidor lê e escreve (RLS ligado, sem política), como no resto do app.

create table if not exists public.google_connection (
  id smallint primary key default 1 check (id = 1),
  email text not null default '',
  refresh_token text not null,
  connected_at timestamptz not null default now()
);

alter table public.google_connection enable row level security;
notify pgrst, 'reload schema';
