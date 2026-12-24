-- Cada cliente tem até dois planos por mês: o orgânico e o de tráfego pago.
-- O orgânico continua nascendo sozinho; o pago é criado por quem planeja.
-- Campanhas seguem sem mês e sem limite.
begin;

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

commit;
