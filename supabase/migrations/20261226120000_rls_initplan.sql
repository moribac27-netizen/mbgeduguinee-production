-- Performance (audit) : dans les règles d'accès (RLS), auth.uid() est réécrit en (select auth.uid()).
-- Le sens de chaque règle est strictement identique ; la valeur n'est plus recalculée ligne par ligne.
do $$
declare
  r record;
  v_using text;
  v_check text;
  v_sql text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and coalesce(qual, '') || coalesce(with_check, '') ~ 'auth\.uid\(\)'
       and coalesce(qual, '') || coalesce(with_check, '') !~ '\( SELECT auth\.uid\(\)'
  loop
    v_using := case when r.qual is null then null else regexp_replace(r.qual, 'auth\.uid\(\)', '(select auth.uid())', 'g') end;
    v_check := case when r.with_check is null then null else regexp_replace(r.with_check, 'auth\.uid\(\)', '(select auth.uid())', 'g') end;
    v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if v_using is not null then v_sql := v_sql || ' using (' || v_using || ')'; end if;
    if v_check is not null then v_sql := v_sql || ' with check (' || v_check || ')'; end if;
    execute v_sql;
  end loop;
end $$;
