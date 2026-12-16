-- Compléments au paiement annuel en 2 tranches (annual_2x, déjà en base) :
-- rappels de la tranche 2, tableau financier Super Admin, changement de plan bloqué,
-- libellé SMS, et interrupteur par école (activé par défaut : comportement actuel conservé).
-- Ne remplace pas les fonctions de l'autre migration : seulement des ajouts ciblés.

alter table public.school_offer_subscriptions add column if not exists two_tranches boolean not null default true;

-- Lecture synthétique des tranches (même forme que celle utilisée par les rappels et le tableau financier)
create or replace function public._flat_tranches(_sub public.school_offer_subscriptions) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare
  v_cfg jsonb := public.platform_setting('billing.flat', '{"due_day":5,"grace_days":15}'::jsonb);
  v_due_day int := greatest(1, least(28, coalesce((v_cfg->>'due_day')::int, 5)));
  v_grace int := greatest(0, coalesce((v_cfg->>'grace_days')::int, 15));
  v_total numeric; v_t1 numeric; v_t2 numeric; v_due2 date; v_val numeric; v_pend numeric;
  p1 public.school_flat_payments; p2 public.school_flat_payments;
begin
  if _sub.id is null then return jsonb_build_object('active', false); end if;
  v_total := public.flat_offer_annual_price(_sub.monthly_price, 1);
  select * into p1 from public.school_flat_payments where school_id = _sub.school_id and academic_year = _sub.academic_year
     and period_type = 'annual_2x' and annual_tranche = 1 and status <> all (array['REJECTED','CANCELLED']) order by declared_at desc limit 1;
  select * into p2 from public.school_flat_payments where school_id = _sub.school_id and academic_year = _sub.academic_year
     and period_type = 'annual_2x' and annual_tranche = 2 and status <> all (array['REJECTED','CANCELLED']) order by declared_at desc limit 1;
  v_t1 := coalesce(p1.amount, round(v_total / 2));
  v_t2 := coalesce(p2.amount, v_total - v_t1);
  if p1.id is not null and p1.status = 'VALIDATED' then
    v_due2 := coalesce(p2.tranche_due_date, (date_trunc('month', p1.reviewed_at at time zone 'Africa/Conakry') + interval '6 months')::date + (v_due_day - 1));
  end if;
  v_val := (case when p1.status = 'VALIDATED' then p1.amount else 0 end) + (case when p2.status = 'VALIDATED' then p2.amount else 0 end);
  v_pend := (case when p1.status = 'PENDING' then p1.amount else 0 end) + (case when p2.status = 'PENDING' then p2.amount else 0 end);
  return jsonb_build_object('active', (p1.id is not null or p2.id is not null), 'total', v_t1 + v_t2, 'grace_days', v_grace,
    'validated_amount', v_val, 'pending_amount', v_pend, 'balance', greatest(v_t1 + v_t2 - v_val, 0),
    't1', jsonb_build_object('amount', v_t1, 'status', p1.status),
    't2', jsonb_build_object('amount', v_t2, 'status', p2.status, 'due_date', v_due2));
end $fn$;
revoke all on function public._flat_tranches(public.school_offer_subscriptions) from public, anon, authenticated;

create or replace function pg_temp._patch(_sig text, _old text, _new text, _marker text) returns void language plpgsql as $p$
declare v_src text;
begin
  _old := replace(_old, E'\r', ''); _new := replace(_new, E'\r', '');  -- insensible aux fins de ligne Windows (CRLF)
  v_src := pg_get_functiondef(_sig::regprocedure);
  if position(_marker in v_src) > 0 then return; end if;
  if position(_old in v_src) = 0 then raise exception 'PATCH_NOT_APPLIED: % :: %', _sig, left(_old, 90); end if;
  execute replace(v_src, _old, _new);
end $p$;

-- Interrupteur par école : refuse une NOUVELLE déclaration en 2 tranches si l'école n'y est pas autorisée
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$elsif _period_type = 'annual_2x' then
    v_month := null;$o$,
  $n$elsif _period_type = 'annual_2x' then
    v_month := null;
    if not coalesce(v_sub.two_tranches, true) and not exists (select 1 from public.school_flat_payments x where x.school_id = v_school
         and x.academic_year = v_sub.academic_year and x.period_type = 'annual_2x' and x.status not in ('REJECTED','CANCELLED')) then
      raise exception 'TWO_TRANCHES_NOT_ENABLED';
    end if;$n$,
  $m$TWO_TRANCHES_NOT_ENABLED$m$);

-- 3e) Changement de formule : indisponible en paiement annuel (direct ou en tranches)
select pg_temp._patch('public._flat_change_calc(school_offer_subscriptions,subscription_offers)',
  $o$x.period_type = 'annual' and x.status not in ('REJECTED','CANCELLED')) then raise exception 'ANNUAL_CHANGE_UNSUPPORTED'$o$,
  $n$x.period_type in ('annual','annual_2x') and x.status not in ('REJECTED','CANCELLED')) then raise exception 'ANNUAL_CHANGE_UNSUPPORTED'$n$,
  $m$('annual','annual_2x')$m$);

-- 3f) Validation automatique par SMS : libellé de la notification
select pg_temp._patch('public._auto_validate_flat_by_sms(bigint)',
  $o$v_label := case when p.period_type = 'annual' then 'année ' || p.academic_year$o$,
  $n$v_label := case when p.period_type = 'annual_2x' then 'tranche ' || p.annual_tranche || '/2 de l''année ' || p.academic_year
                  when p.period_type = 'annual' then 'année ' || p.academic_year$n$,
  $m$annual_2x$m$);

-- 3g) Rappels automatiques : les écoles en tranches ne reçoivent ni rappel mensuel ni « période d'essai terminée »
select pg_temp._patch('public.run_flat_billing_reminders(date)',
  $o$p.period_type = 'annual' and p.status not in ('REJECTED','CANCELLED'))$o$,
  $n$p.period_type in ('annual','annual_2x') and p.status not in ('REJECTED','CANCELLED'))$n$,
  $m$('annual','annual_2x')$m$);
select pg_temp._patch('public.run_flat_billing_reminders(date)',
  $o$-- 3a) Paiements : ÉCHÉANCIER (solde réparti)$o$,
  $n$-- 3-bis) Paiement annuel en 2 tranches : rappels de la tranche 2
    v_view := public._flat_tranches(v_sub);
    if coalesce((v_view->>'active')::boolean, false) then
      perform public.flat_sync_state(r.school_id);   -- suspension / réactivation détectées une seule fois
      v_due := (v_view->'t2'->>'due_date')::date;
      if (v_view->'t1'->>'status') = 'VALIDATED' and (v_view->'t2'->>'status') is null then
        v_amt := (v_view->'t2'->>'amount')::numeric;
        v_left := v_due - v_today;
        v_txt := format('%s — formule %s : la 2e tranche (%s) est à régler le %s. Réglez par Orange Money puis déclarez la référence dans « Mon forfait ».',
                        v_name, v_sub.offer_name, public._fmt_gnf(v_amt), to_char(v_due, 'DD/MM/YYYY'));
        if v_today > v_due + v_grace then
          n_adm := n_adm + public._flat_notify_admins(r.school_id, 'tr2_late_admin:' || v_sub.id, 'flat_payment_admin', 'École en retard (2e tranche)',
            format('%s : 2e tranche du %s non réglée (%s).', v_name, to_char(v_due, 'DD/MM/YYYY'), public._fmt_gnf(v_amt)));
        elsif v_today > v_due then
          n_pay := n_pay + public._flat_notify_school(r.school_id, 'tr2_late:' || v_sub.id, 'flat_payment', '2e tranche en retard',
            v_txt || format(' Il vous reste %s jour(s) avant la suspension de l''accès.', (v_due + v_grace) - v_today));
        elsif v_left = 0 then
          n_pay := n_pay + public._flat_notify_school(r.school_id, 'tr2_due0:' || v_sub.id, 'flat_payment', '2e tranche à régler aujourd''hui', v_txt);
        elsif v_left between 1 and 7 then
          n_pay := n_pay + public._flat_notify_school(r.school_id, 'tr2_due7:' || v_sub.id, 'flat_payment', '2e tranche dans ' || v_left || ' jour(s)', v_txt);
        elsif v_left between 8 and 30 then
          n_pay := n_pay + public._flat_notify_school(r.school_id, 'tr2_due30:' || v_sub.id, 'flat_payment', '2e tranche le ' || to_char(v_due, 'DD/MM/YYYY'), v_txt);
        end if;
      end if;
      continue;
    end if;

    -- 3a) Paiements : ÉCHÉANCIER (solde réparti)$n$,
  $m$3-bis$m$);

-- 3h) Tableau financier Super Admin : solde / retard / prochaine échéance des écoles en tranches
select pg_temp._patch('public.flat_financial_dashboard()',
  $o$'balance', coalesce((select sum(greatest(i.amount_due - i.amount_paid, 0)) from public.school_flat_installments i where i.subscription_id = f.sub_id and i.status in ('pending','partial','overdue')), 0),$o$,
  $n$'balance', coalesce((select (q.t->>'balance')::numeric from (select public._flat_tranches(s) as t from public.school_offer_subscriptions s where s.id = f.sub_id) q where (q.t->>'active')::boolean),
                         (select sum(greatest(i.amount_due - i.amount_paid, 0)) from public.school_flat_installments i where i.subscription_id = f.sub_id and i.status in ('pending','partial','overdue')), 0),$n$,
  $m$_flat_tranches(s) as t$m$);
select pg_temp._patch('public.flat_financial_dashboard()',
  $o$'overdue', coalesce((select sum(greatest(i.amount_due - i.amount_paid, 0)) from public.school_flat_installments i where i.subscription_id = f.sub_id and i.status = 'overdue'), 0),$o$,
  $n$'overdue', coalesce((select case when coalesce(q.t->'t2'->>'status', '') <> 'VALIDATED' and today > (q.t->'t2'->>'due_date')::date then (q.t->'t2'->>'amount')::numeric else 0 end
                            from (select public._flat_tranches(s) as t from public.school_offer_subscriptions s where s.id = f.sub_id) q where (q.t->>'active')::boolean),
                         (select sum(greatest(i.amount_due - i.amount_paid, 0)) from public.school_flat_installments i where i.subscription_id = f.sub_id and i.status = 'overdue'), 0),$n$,
  $m$then (q.t->'t2'->>'amount')::numeric$m$);
select pg_temp._patch('public.flat_financial_dashboard()',
  $o$'next_due', (select min(i.due_date) from public.school_flat_installments i where i.subscription_id = f.sub_id and i.status in ('pending','partial','overdue'))$o$,
  $n$'next_due', coalesce((select (q.t->'t2'->>'due_date')::date from (select public._flat_tranches(s) as t from public.school_offer_subscriptions s where s.id = f.sub_id) q
                            where (q.t->>'active')::boolean and coalesce(q.t->'t2'->>'status', '') <> 'VALIDATED'),
                          (select min(i.due_date) from public.school_flat_installments i where i.subscription_id = f.sub_id and i.status in ('pending','partial','overdue')))$n$,
  $m$(q.t->'t2'->>'due_date')::date$m$);


-- « Mon forfait » : indique si l'option 2 tranches est ouverte pour l'école
do $$
begin
  if to_regprocedure('public._my_flat_offer_status_core()') is null then
    alter function public.my_flat_offer_status() rename to _my_flat_offer_status_core;
  end if;
end $$;

create or replace function public.my_flat_offer_status() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v jsonb := public._my_flat_offer_status_core(); v_sub public.school_offer_subscriptions;
begin
  if v is null or public.current_school_id() is null then return v; end if;
  v_sub := public._school_flat_sub(public.current_school_id());
  if v_sub.id is null then return v; end if;
  return v || jsonb_build_object('annual_2x_allowed', coalesce(v_sub.two_tranches, true));
end $fn$;
revoke all on function public.my_flat_offer_status() from public, anon;
grant execute on function public.my_flat_offer_status() to authenticated;
revoke all on function public._my_flat_offer_status_core() from public, anon, authenticated;

-- Super Admin : activer / désactiver l'option école par école
create or replace function public.set_school_two_tranches(_school_id uuid, _enabled boolean) returns jsonb
language plpgsql security definer set search_path to 'public' as $fn$
declare v_sub public.school_offer_subscriptions;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  v_sub := public._school_flat_sub(_school_id);
  if v_sub.id is null then raise exception 'NO_FLAT_OFFER'; end if;
  update public.school_offer_subscriptions set two_tranches = _enabled, updated_at = now() where id = v_sub.id;
  return jsonb_build_object('school_id', _school_id, 'enabled', _enabled);
end $fn$;

create or replace function public.two_tranches_overview() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v jsonb;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('school_id', x.school_id, 'school_name', sc.name, 'offer_name', s.offer_name,
           'allowed', coalesce(s.two_tranches, true), 'tranches', public._flat_tranches(s)) order by sc.name), '[]'::jsonb)
    into v
    from (select distinct school_id from public.school_offer_subscriptions where offer_type = 'per_school' and status = 'active') x
    join public.schools sc on sc.id = x.school_id
    cross join lateral (select * from public._school_flat_sub(x.school_id)) s
   where s.id is not null;
  return v;
end $fn$;

revoke all on function public.set_school_two_tranches(uuid, boolean) from public, anon;
revoke all on function public.two_tranches_overview() from public, anon;
grant execute on function public.set_school_two_tranches(uuid, boolean) to authenticated;
grant execute on function public.two_tranches_overview() to authenticated;
