-- O Dashboard lia o histórico inteiro de cada tarefa, com o antes e o depois de
-- cada texto, só para saber quem mexeu e quando. Esta função devolve o mesmo
-- histórico sem os textos. Só acrescenta: nada muda na tabela.
create or replace function public.dashboard_comments(t public.tasks) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'kind', c -> 'kind', 'fieldKey', c -> 'fieldKey', 'authorMemberId', c -> 'authorMemberId', 'createdAt', c -> 'createdAt',
    'oldValue', case when c ->> 'fieldKey' in ('assigneeId', 'dueDate', 'status') then c -> 'oldValue' end,
    'newValue', case when c ->> 'fieldKey' in ('assigneeId', 'dueDate', 'status') then c -> 'newValue' end
  )) order by n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(t.comments) = 'array' then t.comments else '[]'::jsonb end) with ordinality as e(c, n);
$$;
revoke all on function public.dashboard_comments(public.tasks) from public, anon, authenticated;
grant execute on function public.dashboard_comments(public.tasks) to service_role;

notify pgrst, 'reload schema';
