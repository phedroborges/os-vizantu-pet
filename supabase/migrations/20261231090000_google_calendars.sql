-- A agenda do CRM no Google Agenda de cada pessoa. O sistema cria uma agenda só
-- dele e guarda o que já mandou, para mandar apenas o que mudou. A permissão entra
-- cifrada (CREDENTIALS_KEY do servidor). Só o servidor lê e escreve.

create table if not exists public.google_calendars (
  member_id uuid primary key references public.members(id) on delete cascade,
  email text not null default '',
  refresh_token text not null,
  calendar_id text not null,
  -- Código do compromisso no Google e a versão que está lá.
  events jsonb not null default '{}',
  problem text,
  connected_at timestamptz not null default now(),
  synced_at timestamptz
);

alter table public.google_calendars enable row level security;
notify pgrst, 'reload schema';
