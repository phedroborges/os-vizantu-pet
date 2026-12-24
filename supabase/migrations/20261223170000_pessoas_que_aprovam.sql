-- Quem responde pelo cliente. O link é um só, vai no grupo: na primeira vez a
-- pessoa escreve o nome, nas próximas ela só toca nele, em qualquer aparelho.
begin;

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

commit;
