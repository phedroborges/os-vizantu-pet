-- Reunião com link do Meet e convite pelo Google Agenda. Só acrescenta.

-- Quem conectou antes só tinha dado as horas ocupadas: precisa conectar de novo.
alter table public.google_calendars add column if not exists reads_events boolean not null default false;

alter table public.crm_activities
  add column if not exists minutes smallint check (minutes between 15 and 600),
  add column if not exists guests text[] not null default '{}',
  add column if not exists meet_url text,
  -- O evento no Google e de quem é a agenda em que ele está.
  add column if not exists google_event_id text,
  add column if not exists google_member_id uuid references public.members(id) on delete set null;
create index if not exists crm_activities_google_idx on public.crm_activities (google_member_id) where google_event_id is not null;

notify pgrst, 'reload schema';
