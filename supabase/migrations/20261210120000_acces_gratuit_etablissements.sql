-- Accès gratuit accordé par le Super Admin à certains établissements.
-- ADDITIF : une nouvelle table + une fonction privée + des garde-fous « si école gratuite alors … » ajoutés en tête
-- de fonctions existantes. Aucune donnée existante n'est modifiée. Une école sans ligne dans school_free_access
-- se comporte EXACTEMENT comme aujourd'hui.
-- Retour arrière : voir la fin du fichier.

-- 1) Table + historique (Super Admin uniquement) ---------------------------------------------------------------
create table if not exists public.school_free_access (
  school_id  uuid primary key references public.schools(id) on delete cascade,
  active     boolean not null default true,
  reason     text    not null,
  until      date,                       -- null = sans date de fin
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.school_free_access_log (
  id        bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  action    text not null check (action in ('granted','updated','revoked')),
  reason    text,
  until     date,
  actor     uuid,
  at        timestamptz not null default now()
);
alter table public.school_free_access enable row level security;
alter table public.school_free_access_log enable row level security;
revoke all on public.school_free_access, public.school_free_access_log from anon, public;
grant select on public.school_free_access, public.school_free_access_log to authenticated;
drop policy if exists free_access_sa_select on public.school_free_access;
create policy free_access_sa_select on public.school_free_access for select to authenticated using (public.is_super_admin(auth.uid()));
drop policy if exists free_access_log_sa_select on public.school_free_access_log;
create policy free_access_log_sa_select on public.school_free_access_log for select to authenticated using (public.is_super_admin(auth.uid()));
-- aucune politique d'écriture : seules les fonctions ci-dessous (SECURITY DEFINER, Super Admin) écrivent.

-- 2) Fonction PRIVÉE : l'école a-t-elle un accès gratuit en cours ? (non appelable par les utilisateurs) ----------
create or replace function public._school_has_free_access(_school_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.school_free_access f
                  where f.school_id = _school_id and f.active
                    and (f.until is null or f.until >= (now() at time zone 'Africa/Conakry')::date))
$$;
revoke execute on function public._school_has_free_access(uuid) from public, anon, authenticated;
grant execute on function public._school_has_free_access(uuid) to service_role;

-- 3) Fonctions Super Admin : accorder / retirer / lister -------------------------------------------------------
create or replace function public.set_school_free_access(_school_id uuid, _enabled boolean, _reason text default null, _until date default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_today date := (now() at time zone 'Africa/Conakry')::date; v_existing boolean;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  if not exists (select 1 from public.schools where id = _school_id) then raise exception 'Établissement introuvable'; end if;
  select exists (select 1 from public.school_free_access where school_id = _school_id) into v_existing;
  if _enabled then
    if coalesce(btrim(_reason), '') = '' then raise exception 'Le motif de la gratuité est obligatoire'; end if;
    if _until is not null and _until < v_today then raise exception 'La date de fin est déjà passée'; end if;
    insert into public.school_free_access(school_id, active, reason, until, granted_by)
      values (_school_id, true, btrim(_reason), _until, auth.uid())
    on conflict (school_id) do update
      set active = true, reason = btrim(_reason), until = _until, updated_at = now();
    insert into public.school_free_access_log(school_id, action, reason, until, actor)
      values (_school_id, case when v_existing then 'updated' else 'granted' end, btrim(_reason), _until, auth.uid());
    -- Une école suspendue pour impayé retrouve l'accès tout de suite, sans notification « paiement confirmé » inexacte.
    update public.flat_billing_state set state = 'active', since = now(), updated_at = now()
     where school_id = _school_id and state = 'suspended';
  else
    update public.school_free_access set active = false, updated_at = now() where school_id = _school_id;
    if v_existing then
      insert into public.school_free_access_log(school_id, action, reason, until, actor)
        values (_school_id, 'revoked', nullif(btrim(coalesce(_reason, '')), ''), null, auth.uid());
    end if;
  end if;
  return jsonb_build_object('school_id', _school_id, 'enabled', _enabled, 'effective', public._school_has_free_access(_school_id));
end $$;
revoke execute on function public.set_school_free_access(uuid, boolean, text, date) from public, anon;
grant execute on function public.set_school_free_access(uuid, boolean, text, date) to authenticated, service_role;

create or replace function public.free_access_overview()
returns table(school_id uuid, school_name text, school_status text, active boolean, effective boolean, reason text, until date,
              granted_at timestamptz, students_count integer)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  return query
  select f.school_id, sc.name, sc.status, f.active, public._school_has_free_access(f.school_id), f.reason, f.until, f.granted_at,
         (select count(*)::int from public.students st where st.school_id = f.school_id and st.status = 'actif')
    from public.school_free_access f join public.schools sc on sc.id = f.school_id
   order by sc.name;
end $$;
revoke execute on function public.free_access_overview() from public, anon;
grant execute on function public.free_access_overview() to authenticated, service_role;

-- 4) Garde-fous « école gratuite » dans les fonctions existantes ------------------------------------------------
-- 4a) « En règle » : une école gratuite l'est toujours. Conséquence en cascade : phase « active », jamais suspendue
--     pour impayé, accès FULL, élèves déverrouillés (flat). La suspension MANUELLE (statut école) reste appliquée.
create or replace function public.school_flat_in_good_standing(_school_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public._school_has_free_access(_school_id)
      or public._flat_standing_at(_school_id, (now() at time zone 'Africa/Conakry')::date)
$$;

-- 4b) Accès global de l'école : FULL pour une école gratuite (y compris cotisation par élève).
create or replace function public.school_access_mode(_school_id uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  SELECT CASE
    WHEN public.is_super_admin(auth.uid()) THEN 'FULL'
    WHEN public._school_has_free_access(_school_id) THEN 'FULL'
    WHEN (public._school_flat_sub(_school_id)).id IS NOT NULL THEN
      CASE WHEN public.same_school(_school_id) AND public.school_flat_phase(_school_id) IN ('active','trial') THEN 'FULL' ELSE 'RESTRICTED' END
    WHEN public.school_paid_students_count(_school_id) >= 20 THEN 'FULL'
    ELSE 'RESTRICTED'
  END;
$$;

-- 4c) Élève « en règle » (notes, bulletins, cartes…) : tous les élèves d'une école gratuite le sont.
create or replace function public.student_contribution_validated(_student_id uuid, _academic_year text default null)
returns boolean language plpgsql stable security definer set search_path to 'public' as $$
DECLARE v_school uuid;
BEGIN
  SELECT school_id INTO v_school FROM public.students WHERE id = _student_id;
  IF v_school IS NULL THEN RETURN false; END IF;
  IF NOT (public.is_super_admin(auth.uid()) OR public.same_school(v_school)
          OR public.is_parent_of_student(auth.uid(), _student_id)
          OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = _student_id AND s.student_user_id = auth.uid())) THEN
    RETURN false;
  END IF;
  IF public._school_has_free_access(v_school) THEN RETURN true; END IF;
  IF (public._school_flat_sub(v_school)).id IS NOT NULL THEN
    RETURN public.school_flat_phase(v_school) IN ('active','trial');
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.student_plan_payments p
                 WHERE p.student_id = _student_id AND p.school_id = v_school
                   AND p.academic_year = COALESCE(_academic_year, public.school_academic_year(v_school))
                   AND p.status = 'VALIDATED');
END;
$$;

-- 4d) Résumé d'accès : ajoute « free_access » (le reste est identique) pour l'interface.
create or replace function public.school_access_summary(_school_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
DECLARE
  v_count integer;
  v_super boolean := public.is_super_admin(auth.uid());
BEGIN
  IF NOT (v_super OR public.same_school(_school_id)) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  v_count := public.school_paid_students_count(_school_id);
  RETURN jsonb_build_object(
    'school_id', _school_id,
    'academic_year', public.school_academic_year(_school_id),
    'paid_count', v_count,
    'threshold', 20,
    'access_mode', public.school_access_mode(_school_id),
    'super_admin_bypass', v_super,
    'unit_price', 50000,
    'school_share', 15000,
    'remaining', GREATEST(20 - v_count, 0),
    'free_access', public._school_has_free_access(_school_id)
  );
END;
$$;

-- 4e) Plafond d'élèves : illimité pour une école gratuite (décision validée).
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.enforce_student_limit()'::regprocedure) into d;
  if d like '%_school_has_free_access%' then return; end if;
  n := replace(d, 'v_sub := public._school_flat_sub(NEW.school_id);',
    'if public._school_has_free_access(NEW.school_id) then return NEW; end if;' || E'\n  ' || 'v_sub := public._school_flat_sub(NEW.school_id);');
  if n = d then raise exception 'PATCH_NOT_APPLIED enforce_student_limit'; end if;
  execute n;
end $$;

-- 4f) Relances de paiement du forfait : aucune relance pour une école gratuite.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.run_flat_billing_reminders(date)'::regprocedure) into d;
  if d like '%_school_has_free_access%' then return; end if;
  n := replace(d, 'from public.school_offer_subscriptions where offer_type = ''per_school'' and status = ''active'' loop',
    'from public.school_offer_subscriptions where offer_type = ''per_school'' and status = ''active'' and not public._school_has_free_access(school_id) loop');
  if n = d then raise exception 'PATCH_NOT_APPLIED run_flat_billing_reminders'; end if;
  execute n;
end $$;

-- 4g) « Mon forfait » : l'interface reçoit free_access = true et un statut « active » (aucun paiement réclamé).
create or replace function public._free_access_overlay(_v jsonb) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select case
    when _v is null or public.current_school_id() is null or not public._school_has_free_access(public.current_school_id()) then _v
    else _v || jsonb_build_object('free_access', true, 'payment_status', 'active', 'phase', 'active', 'in_good_standing', true,
                                   'free_until', (select f.until from public.school_free_access f where f.school_id = public.current_school_id()))
  end
$$;
revoke execute on function public._free_access_overlay(jsonb) from public, anon, authenticated;
grant execute on function public._free_access_overlay(jsonb) to service_role;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.my_flat_offer_status()'::regprocedure) into d;
  if d like '%_free_access_overlay%' then return; end if;
  n := replace(d, 'v jsonb := public._my_flat_offer_status_base();', 'v jsonb := public._free_access_overlay(public._my_flat_offer_status_base());');
  if n = d then raise exception 'PATCH_NOT_APPLIED my_flat_offer_status'; end if;
  execute n;
end $$;

-- ===== RETOUR ARRIÈRE =====
-- Recréer les fonctions 4a–4d avec leur définition d'avant (sans les lignes « _school_has_free_access » ni la clé free_access),
-- retirer le garde-fou des fonctions 4e, 4f, 4g (remplacer le texte ajouté par le texte d'origine),
-- puis : drop function public.set_school_free_access(uuid,boolean,text,date), public.free_access_overview(),
-- public._free_access_overlay(jsonb), public._school_has_free_access(uuid);
-- drop table public.school_free_access_log, public.school_free_access;
