-- Tranche 2 modifiable par le Super Admin (date d'échéance et montant), école par école.
-- Les valeurs sont conservées sur l'abonnement ; une tranche 2 déjà déclarée est mise à jour en même temps.

alter table public.school_offer_subscriptions add column if not exists tranche2_due_override date;
alter table public.school_offer_subscriptions add column if not exists tranche2_amount_override numeric check (tranche2_amount_override is null or tranche2_amount_override > 0);

create or replace function pg_temp._patch(_sig text, _old text, _new text, _marker text) returns void language plpgsql as $p$
declare v_src text;
begin
  _old := replace(_old, E'\r', ''); _new := replace(_new, E'\r', '');
  v_src := pg_get_functiondef(_sig::regprocedure);
  if position(_marker in v_src) > 0 then return; end if;
  if position(_old in v_src) = 0 then raise exception 'PATCH_NOT_APPLIED: % :: %', _sig, left(_old, 90); end if;
  execute replace(v_src, _old, _new);
end $p$;

-- Déclaration de la tranche 2 : date et montant fixés par le Super Admin s'ils existent
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$(date_trunc('month', v_t1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1)$o$,
  $n$coalesce(v_sub.tranche2_due_override, (date_trunc('month', v_t1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1))$n$,
  $m$tranche2_due_override$m$);
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$v_tranche := 2; v_amount := v_total2x - round(v_total2x / 2);$o$,
  $n$v_tranche := 2; v_amount := coalesce(v_sub.tranche2_amount_override, v_total2x - round(v_total2x / 2));$n$,
  $m$tranche2_amount_override$m$);

-- Accès : échéance de la tranche 2
select pg_temp._patch('public._flat_standing_at(uuid,date)',
  $o$(date_trunc('month', v_t1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1)$o$,
  $n$coalesce(v_sub.tranche2_due_override, (date_trunc('month', v_t1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1))$n$,
  $m$tranche2_due_override$m$);

-- Écran « Mon forfait » : échéance, montant, total et solde
select pg_temp._patch('public._flat_annual2x_view(school_offer_subscriptions)',
  $o$(date_trunc('month', t1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1)$o$,
  $n$coalesce(_sub.tranche2_due_override, (date_trunc('month', t1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1))$n$,
  $m$tranche2_due_override$m$);
select pg_temp._patch('public._flat_annual2x_view(school_offer_subscriptions)',
  $o$v_t2_amount numeric := v_total - round(v_total / 2);$o$,
  $n$v_t2_amount numeric := coalesce(_sub.tranche2_amount_override, v_total - round(v_total / 2));$n$,
  $m$tranche2_amount_override$m$);
select pg_temp._patch('public._flat_annual2x_view(school_offer_subscriptions)',
  $o$'total_amount', v_total,$o$, $n$'total_amount', v_t1_amount + v_t2_amount,$n$, $m$v_t1_amount + v_t2_amount,$m$);
select pg_temp._patch('public._flat_annual2x_view(school_offer_subscriptions)',
  $o$'balance', v_total - ($o$, $n$'balance', (v_t1_amount + v_t2_amount) - ($n$, $m$(v_t1_amount + v_t2_amount) - ($m$);

-- Correctif : « déjà réglé » et « reste à payer » ne doivent jamais être vides quand une tranche n'est pas encore déclarée
select pg_temp._patch('public._flat_annual2x_view(school_offer_subscriptions)',
  $o$(t1.status = 'VALIDATED')::int$o$, $n$(coalesce(t1.status, '') = 'VALIDATED')::int$n$, $m$coalesce(t1.status, '') = 'VALIDATED'$m$);
select pg_temp._patch('public._flat_annual2x_view(school_offer_subscriptions)',
  $o$(t2.status = 'VALIDATED')::int$o$, $n$(coalesce(t2.status, '') = 'VALIDATED')::int$n$, $m$coalesce(t2.status, '') = 'VALIDATED'$m$);

-- Rappels et tableau financier
select pg_temp._patch('public._flat_tranches(school_offer_subscriptions)',
  $o$(date_trunc('month', p1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1)$o$,
  $n$coalesce(_sub.tranche2_due_override, (date_trunc('month', p1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1))$n$,
  $m$tranche2_due_override$m$);
select pg_temp._patch('public._flat_tranches(school_offer_subscriptions)',
  $o$v_t2 := coalesce(p2.amount, v_total - v_t1);$o$,
  $n$v_t2 := coalesce(p2.amount, _sub.tranche2_amount_override, v_total - v_t1);$n$,
  $m$tranche2_amount_override$m$);

-- Super Admin : fixer (ou remettre par défaut avec NULL) la date et le montant de la tranche 2
create or replace function public.set_tranche2_terms(_school_id uuid, _due_date date, _amount numeric) returns jsonb
language plpgsql security definer set search_path to 'public' as $fn$
declare v_sub public.school_offer_subscriptions; p2 public.school_flat_payments;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  v_sub := public._school_flat_sub(_school_id);
  if v_sub.id is null then raise exception 'NO_FLAT_OFFER'; end if;
  if _amount is not null and (_amount <= 0 or _amount <> trunc(_amount)) then raise exception 'AMOUNT_INVALID'; end if;
  select * into p2 from public.school_flat_payments where school_id = _school_id and academic_year = v_sub.academic_year
     and period_type = 'annual_2x' and annual_tranche = 2 and status <> all (array['REJECTED','CANCELLED']) order by declared_at desc limit 1 for update;
  if p2.id is not null and _amount is not null and _amount <> p2.amount and p2.status = 'VALIDATED' then raise exception 'TRANCHE2_AMOUNT_LOCKED'; end if;
  update public.school_offer_subscriptions set tranche2_due_override = _due_date, tranche2_amount_override = _amount, updated_at = now() where id = v_sub.id;
  if p2.id is not null then
    update public.school_flat_payments set tranche_due_date = coalesce(_due_date, tranche_due_date),
           amount = case when status = 'PENDING' and _amount is not null then _amount else amount end where id = p2.id;
  end if;
  perform public.flat_sync_state(_school_id);
  return jsonb_build_object('school_id', _school_id, 'due_date', _due_date, 'amount', _amount);
end $fn$;
revoke all on function public.set_tranche2_terms(uuid, date, numeric) from public, anon;
grant execute on function public.set_tranche2_terms(uuid, date, numeric) to authenticated;

-- Vue Super Admin : ajoute les valeurs fixées
create or replace function public.two_tranches_overview() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v jsonb;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('school_id', x.school_id, 'school_name', sc.name, 'offer_name', s.offer_name,
           'allowed', coalesce(s.two_tranches, true), 'tranches', public._flat_tranches(s),
           't2_due_override', s.tranche2_due_override, 't2_amount_override', s.tranche2_amount_override) order by sc.name), '[]'::jsonb)
    into v
    from (select distinct school_id from public.school_offer_subscriptions where offer_type = 'per_school' and status = 'active') x
    join public.schools sc on sc.id = x.school_id
    cross join lateral (select * from public._school_flat_sub(x.school_id)) s
   where s.id is not null;
  return v;
end $fn$;
revoke all on function public.two_tranches_overview() from public, anon;
grant execute on function public.two_tranches_overview() to authenticated;
