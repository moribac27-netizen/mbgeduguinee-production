-- INDICATEURS DE RISQUE ÉLÈVE (échec, abandon, retard de paiement) — mode observation.
--  * risk_snapshots     : photo hebdomadaire des niveaux d'alerte (historique, base des futurs modèles)
--  * risk_interventions : suivi des actions menées pour réduire un risque
-- Les niveaux sont des ALERTES transparentes (règles expliquées), pas des probabilités.
-- Retour arrière : drop table risk_interventions, risk_snapshots; drop function risk_can_see, risk_row_guard.
-- Idempotent. Aucune donnée existante touchée.

create table if not exists public.risk_snapshots (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null default public.current_school_id() references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  academic_year text not null,
  week_start date not null,
  risk_type text not null check (risk_type in ('echec','abandon','paiement')),
  level text not null check (level in ('faible','moyen','eleve','insuffisant')),
  factors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (student_id, week_start, risk_type)
);
create index if not exists risk_snapshots_school_week_idx on public.risk_snapshots (school_id, week_start desc, risk_type);

create table if not exists public.risk_interventions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null default public.current_school_id() references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  risk_type text not null check (risk_type in ('echec','abandon','paiement')),
  action text not null check (length(btrim(action)) between 1 and 500),
  status text not null default 'a_faire' check (status in ('a_faire','en_cours','fait','abandonne')),
  note text check (note is null or length(note) <= 2000),
  due_on date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists risk_interventions_student_idx on public.risk_interventions (student_id, created_at desc);

-- Pédagogie / abandon : direction. Retard de paiement : direction et comptabilité.
create or replace function public.risk_can_see(_type text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select public.is_super_admin(auth.uid()) or public.is_direction(auth.uid())
      or (_type = 'paiement' and public.has_role(auth.uid(), 'comptable'::public.app_role))
$function$;
revoke execute on function public.risk_can_see(text) from public, anon;
grant execute on function public.risk_can_see(text) to authenticated;

create or replace function public.risk_row_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare sid uuid;
begin
  select school_id into sid from public.students where id = new.student_id;
  if sid is null then raise exception 'Élève introuvable'; end if;
  new.school_id := sid;
  if tg_table_name = 'risk_interventions' then
    new.updated_at := now();
    if tg_op = 'UPDATE' then new.student_id := old.student_id; new.risk_type := old.risk_type; new.created_by := old.created_by; end if;
  end if;
  return new;
end $function$;
drop trigger if exists risk_snapshots_guard on public.risk_snapshots;
create trigger risk_snapshots_guard before insert on public.risk_snapshots for each row execute function public.risk_row_guard();
drop trigger if exists risk_interventions_guard on public.risk_interventions;
create trigger risk_interventions_guard before insert or update on public.risk_interventions for each row execute function public.risk_row_guard();

alter table public.risk_snapshots enable row level security;
alter table public.risk_interventions enable row level security;
revoke all on public.risk_snapshots, public.risk_interventions from anon;
grant select, insert, update on public.risk_snapshots to authenticated;
grant select, insert, update, delete on public.risk_interventions to authenticated;

drop policy if exists risk_snapshots_read on public.risk_snapshots;
create policy risk_snapshots_read on public.risk_snapshots for select to authenticated using (public.risk_can_see(risk_type));
drop policy if exists risk_snapshots_insert on public.risk_snapshots;
create policy risk_snapshots_insert on public.risk_snapshots for insert to authenticated with check (public.risk_can_see(risk_type));
drop policy if exists risk_snapshots_update on public.risk_snapshots;
create policy risk_snapshots_update on public.risk_snapshots for update to authenticated using (public.risk_can_see(risk_type)) with check (public.risk_can_see(risk_type));
drop policy if exists risk_interventions_all on public.risk_interventions;
create policy risk_interventions_all on public.risk_interventions for all to authenticated using (public.risk_can_see(risk_type)) with check (public.risk_can_see(risk_type));

do $$
declare t text;
begin
  foreach t in array array['risk_snapshots','risk_interventions'] loop
    execute format('drop policy if exists block_when_suspended on public.%I', t);
    execute format('create policy block_when_suspended on public.%I as restrictive for all using (not public.school_suspended(school_id)) with check (not public.school_suspended(school_id))', t);
    execute format('drop policy if exists founder_deny on public.%I', t);
    execute format('create policy founder_deny on public.%I as restrictive for all using ((select not public.is_pure_founder())) with check ((select not public.is_pure_founder()))', t);
    execute format('drop policy if exists offer_login_gate on public.%I', t);
    execute format('create policy offer_login_gate on public.%I as restrictive for all using ((select public.school_login_allowed())) with check ((select public.school_login_allowed()))', t);
    execute format('drop policy if exists prod_tenant_boundary on public.%I', t);
    execute format('create policy prod_tenant_boundary on public.%I as restrictive for all using (public.is_super_admin(auth.uid()) or public.same_school(school_id)) with check (public.is_super_admin(auth.uid()) or public.same_school(school_id))', t);
    execute format('drop policy if exists suspension_gate on public.%I', t);
    execute format('create policy suspension_gate on public.%I as restrictive for all using (not (select public.my_school_suspended()))', t);
    execute format('drop policy if exists block_insert_when_expired on public.%I', t);
    execute format('create policy block_insert_when_expired on public.%I as restrictive for insert with check (not public.school_write_blocked(school_id))', t);
    execute format('drop policy if exists block_update_when_expired on public.%I', t);
    execute format('create policy block_update_when_expired on public.%I as restrictive for update using (not public.school_write_blocked(school_id))', t);
  end loop;
end $$;
