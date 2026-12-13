-- Suite de l'accès gratuit : tableaux de bord alignés. ADDITIF et idempotent (chaque remplacement s'arrête s'il est déjà fait).
-- 1) Tableau financier Super Admin (forfaits) : une école gratuite n'a ni solde ni retard et porte l'indicateur free_access.
-- 2) Vue Fondateur : l'école porte l'indicateur free_access (affichage « Accès gratuit », plus d'alerte de paiement).
-- 3) Tableau de bord financier de l'école : mêmes règles que la vue Fondateur — élèves ACTIFS seulement (les trop-perçus
--    étaient déjà plafonnés élève par élève). Aligne « Tableau de bord », « Prévisions » et « Fondateur ».
-- Retour arrière : recréer les trois fonctions sans les lignes ajoutées (voir les fragments ci-dessous) ; drop function public._free_access_schools_overlay(jsonb).

create or replace function public._free_access_schools_overlay(_schools jsonb) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(
           case when public._school_has_free_access((e->>'school_id')::uuid)
                then e || jsonb_build_object('free_access', true, 'balance', 0, 'overdue', 0, 'next_due', null)
                else e || jsonb_build_object('free_access', false) end
           order by o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(_schools, '[]'::jsonb)) with ordinality as t(e, o)
$$;
revoke execute on function public._free_access_schools_overlay(jsonb) from public, anon, authenticated;
grant execute on function public._free_access_schools_overlay(jsonb) to service_role;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.flat_financial_dashboard()'::regprocedure) into d;
  if d like '%_free_access_schools_overlay%' then null; else
    n := replace(d, '''schools'', v_schools', '''schools'', public._free_access_schools_overlay(v_schools)');
    if n = d then raise exception 'PATCH_NOT_APPLIED flat_financial_dashboard'; end if;
    execute n;
  end if;
end $$;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.founder_overview(uuid,date,date)'::regprocedure) into d;
  if d like '%''free_access'', public._school_has_free_access%' then null; else
    n := replace(d, '''name'', v_school.name, ''status'', v_school.status)',
                    '''name'', v_school.name, ''status'', v_school.status, ''free_access'', public._school_has_free_access(v_school.id))');
    if n = d then raise exception 'PATCH_NOT_APPLIED founder_overview'; end if;
    execute n;
  end if;
end $$;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.finance_dashboard()'::regprocedure) into d;
  if d like '%s.status = ''actif'' and coalesce(c.annual_fee%' then null; else
    n := replace(d, 'where s.school_id = v_school and coalesce(c.annual_fee, 0) > 0',
                    'where s.school_id = v_school and s.status = ''actif'' and coalesce(c.annual_fee, 0) > 0');
    if n = d then raise exception 'PATCH_NOT_APPLIED finance_dashboard'; end if;
    execute n;
  end if;
end $$;
