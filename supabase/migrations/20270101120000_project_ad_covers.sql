-- Capas da peça reutilizadas pelo projeto. Os relatórios do sistema antigo continuam intactos.
create table if not exists public.project_ad_covers (
  project_id uuid not null references public.projects(id) on delete cascade,
  media_key text not null check (length(media_key) between 1 and 512),
  poster text not null check (length(poster) <= 180000 and poster like 'data:image/jpeg;base64,%'),
  primary key (project_id, media_key)
);
alter table public.project_ad_covers enable row level security;
