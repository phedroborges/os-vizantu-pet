-- Só leitura: o que existe no banco e quantas linhas há em cada parte. Não mostra dado nenhum.
select 'ja_atualizado', count(*) from information_schema.columns where table_schema='public' and table_name='plans' and column_name='track';
select 'indice_plano', count(*) from pg_indexes where schemaname='public' and indexname in ('plans_project_period_month_key','plans_project_period_month_track_key');
select 'pacote_args', string_agg(pronargs::text, ',') from pg_proc where proname='create_ready_package';
select 'regra_origem', pg_get_constraintdef(oid) from pg_constraint where conname='tasks_assignee_source_check';
select 'origens_usadas', string_agg(distinct assignee_source, ',') from public.tasks;
select 'gatilho_erika', count(*) from pg_trigger where tgname='task_assign_creation_to_erika';
select 'tabelas_usadas', count(*) from pg_tables where schemaname='public' and tablename in ('projects','tasks','plans','plan_captacoes','plan_approval_responses','project_profiles','knowledge_docs','members','project_timeline','project_onboarding');
select 'tabelas_sem_rls', string_agg(tablename, ',') from pg_tables where schemaname='public' and not rowsecurity;
select 'linhas', (select count(*) from public.projects) projetos, (select count(*) from public.tasks) tarefas, (select count(*) from public.plans) planos, (select count(*) from public.members) membros, (select count(*) from public.notifications) avisos, (select count(*) from public.contracts) contratos;
select 'usando_agora', count(*) from pg_stat_activity where state='active' and pid<>pg_backend_pid() and datname=current_database();
