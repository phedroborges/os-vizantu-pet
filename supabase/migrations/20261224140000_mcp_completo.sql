-- Expande as conexões de IA para o MCP completo: permissão de escrita em
-- demandas, suporte ao Gemini e registro das novas ações executadas pela IA.
begin;

alter table public.ai_connections
  add column if not exists can_write boolean not null default true;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_connections'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%provider%'
  loop
    execute format('alter table public.ai_connections drop constraint %I', constraint_name);
  end loop;

  alter table public.ai_connections
    add constraint ai_connections_provider_check
    check (provider in ('claude', 'chatgpt', 'gemini', 'outra'));
end $$;

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_access_log'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%action%'
  loop
    execute format('alter table public.ai_access_log drop constraint %I', constraint_name);
  end loop;

  alter table public.ai_access_log
    add constraint ai_access_log_action_check
    check (action in ('listou', 'leu', 'buscou', 'sugeriu', 'criou', 'editou', 'apagou', 'comentou', 'financeiro', 'prompt'));
end $$;

commit;
