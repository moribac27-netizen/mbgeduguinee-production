-- Durcissement et performance (audit) — aucune donnée modifiée.

-- 1) Les fonctions de déclencheur (triggers) SECURITY DEFINER n'ont pas à être appelables par l'API.
--    Les déclencheurs continuent de fonctionner : le droit EXECUTE n'est vérifié qu'à la création du déclencheur.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.prokind = 'f'
       and pg_get_function_result(p.oid) = 'trigger'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- 2) Index en double (on garde le premier de chaque paire)
drop index if exists public.student_plan_payments_status_idx;
drop index if exists public.tca_class_idx;
drop index if exists public.tca_teacher_idx;

-- 3) Index manquants sur des clés étrangères
create index if not exists idx_elearning_assignments_class on public.elearning_assignments (class_id);
create index if not exists idx_elearning_assignments_subject on public.elearning_assignments (subject_id);
create index if not exists idx_elearning_resources_class on public.elearning_resources (class_id);
create index if not exists idx_elearning_resources_subject on public.elearning_resources (subject_id);
create index if not exists idx_elearning_submissions_class on public.elearning_submissions (class_id);
create index if not exists idx_elearning_submissions_school on public.elearning_submissions (school_id);
create index if not exists idx_fee_adjustments_created_by on public.fee_adjustments (created_by);
create index if not exists idx_fee_adjustments_voided_by on public.fee_adjustments (voided_by);
create index if not exists idx_risk_interventions_school on public.risk_interventions (school_id);
create index if not exists idx_school_free_access_granted_by on public.school_free_access (granted_by);
create index if not exists idx_school_free_access_log_school on public.school_free_access_log (school_id);
