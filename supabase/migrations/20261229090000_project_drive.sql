-- O drive compartilhado de cada cliente, para abrir os arquivos dentro do projeto.
-- Os arquivos continuam no Google Drive: aqui fica só qual drive é de quem.
-- Só o servidor lê e escreve (RLS ligado, sem política), como no resto do app.

create table if not exists public.project_drive (
  project_id uuid primary key references public.projects(id) on delete cascade,
  drive_id text not null,
  drive_name text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.project_drive enable row level security;
notify pgrst, 'reload schema';
