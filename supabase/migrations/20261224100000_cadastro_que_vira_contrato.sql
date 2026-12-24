-- O cadastro do projeto passa a ter o que o contrato precisa, e guarda onde a
-- pessoa parou para continuar depois.
begin;

alter table public.project_profiles add column if not exists representante_nome text;
alter table public.project_profiles add column if not exists representante_cpf text;

-- Nulo quer dizer pronto: todos os projetos que já existem ficam como estão.
alter table public.projects add column if not exists setup_step text;
alter table public.projects drop constraint if exists projects_setup_step_check;
alter table public.projects add constraint projects_setup_step_check
  check (setup_step is null or setup_step in ('dados', 'servico', 'contrato', 'projeto'));

commit;
