-- Décision de passage et mentions : seuils réglables par école + décision remplaçable par la direction.
alter table public.schools add column if not exists decision_rules jsonb not null default '{}'::jsonb;

create table if not exists public.bulletin_decisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null default public.current_school_id() references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year text not null default public.current_academic_year_default(),
  period text not null,
  decision text not null check (char_length(decision) between 1 and 200),
  comment text check (comment is null or char_length(comment) <= 500),
  decided_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (school_id, student_id, academic_year, period)
);
create index if not exists idx_bulletin_decisions_student on public.bulletin_decisions (student_id);

alter table public.bulletin_decisions enable row level security;

-- Garde-fous communs (mêmes que les autres tables scolaires)
drop policy if exists block_when_suspended on public.bulletin_decisions;
create policy block_when_suspended on public.bulletin_decisions as restrictive to authenticated
  using (not public.school_suspended(school_id)) with check (not public.school_suspended(school_id));
drop policy if exists block_write_when_expired on public.bulletin_decisions;
create policy block_write_when_expired on public.bulletin_decisions as restrictive to authenticated
  using (true) with check (not public.school_write_blocked(school_id));
drop policy if exists founder_deny on public.bulletin_decisions;
create policy founder_deny on public.bulletin_decisions as restrictive to authenticated
  using ((select not public.is_pure_founder())) with check ((select not public.is_pure_founder()));
drop policy if exists prod_tenant_boundary on public.bulletin_decisions;
create policy prod_tenant_boundary on public.bulletin_decisions as restrictive to authenticated
  using (public.is_super_admin(auth.uid()) or public.same_school(school_id))
  with check (public.is_super_admin(auth.uid()) or public.same_school(school_id));
drop policy if exists offer_login_gate on public.bulletin_decisions;
create policy offer_login_gate on public.bulletin_decisions as restrictive to authenticated
  using ((select public.school_login_allowed())) with check ((select public.school_login_allowed()));
drop policy if exists suspension_gate on public.bulletin_decisions;
create policy suspension_gate on public.bulletin_decisions as restrictive to authenticated
  using (not (select public.my_school_suspended()));

-- Lecture : personnel de l'école, parent de l'élève, élève lui-même (la décision figure sur le bulletin)
drop policy if exists bulletin_decisions_read on public.bulletin_decisions;
create policy bulletin_decisions_read on public.bulletin_decisions for select to authenticated using (
  public.is_super_admin(auth.uid())
  or (public.is_staff(auth.uid()) and school_id = public.current_school_id())
  or public.is_parent_of_student(auth.uid(), student_id)
  or exists (select 1 from public.students s where s.id = bulletin_decisions.student_id
             and (s.parent_user_id = auth.uid() or s.student_user_id = auth.uid()))
);

-- Écriture : direction de l'école uniquement (et l'élève doit appartenir à l'école)
drop policy if exists bulletin_decisions_direction_write on public.bulletin_decisions;
create policy bulletin_decisions_direction_write on public.bulletin_decisions for all to authenticated
using (
  public.is_super_admin(auth.uid())
  or (public.has_any_role(auth.uid(), array['admin','directeur','directeur_etudes','proviseur']) and school_id = public.current_school_id())
)
with check (
  (public.is_super_admin(auth.uid())
   or (public.has_any_role(auth.uid(), array['admin','directeur','directeur_etudes','proviseur']) and school_id = public.current_school_id()))
  and exists (select 1 from public.students s where s.id = bulletin_decisions.student_id and s.school_id = bulletin_decisions.school_id)
);
