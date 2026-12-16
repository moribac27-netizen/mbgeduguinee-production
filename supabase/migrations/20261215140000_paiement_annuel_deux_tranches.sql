-- Paiement annuel du forfait établissement en DEUX TRANCHES égales.
-- Règle commerciale : mensuel = 12 mois, annuel direct = 10 mois (2 offerts), annuel en 2 tranches = 11 mois (1 offert, réglable).
-- Tranche 1 (moitié, arrondie au-dessus) : à l'inscription, ouvre l'accès. Tranche 2 (reste) : due le 1er février (réglable) + tolérance habituelle.
-- Activation PAR ÉCOLE par le Super Admin (colonne school_offer_subscriptions.two_tranches, défaut false).
-- Additif et idempotent. Chaque modification d'une fonction existante est vérifiée (PATCH_NOT_APPLIED si l'ancre a changé).
-- Les écoles actuelles ne sont pas touchées tant qu'elles ne sont pas activées.

-- 0) Réglage plateforme (modifiable par le Super Admin)
insert into public.platform_settings(key, value)
values ('billing.flat_two_tranches', '{"enabled": true, "free_months": 1, "second_due": "02-01"}'::jsonb)
on conflict (key) do nothing;

-- 1) Structures
alter table public.school_offer_subscriptions add column if not exists two_tranches boolean not null default false;
alter table public.school_flat_payments add column if not exists tranche smallint;

do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.school_flat_payments'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%period_type%' loop
    execute format('alter table public.school_flat_payments drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.school_flat_payments add constraint school_flat_payments_period_chk
  check (period_type in ('monthly', 'annual', 'annual_half'));
alter table public.school_flat_payments add constraint school_flat_payments_shape_chk
  check ((period_type = 'monthly' and period_month is not null and tranche is null)
      or (period_type = 'annual' and period_month is null and tranche is null)
      or (period_type = 'annual_half' and period_month is null and tranche in (1, 2)));

create unique index if not exists school_flat_payments_tranche_uq
  on public.school_flat_payments (school_id, academic_year, tranche)
  where period_type = 'annual_half' and status not in ('REJECTED', 'CANCELLED');

-- 2) État des tranches d'une souscription (source unique de vérité)
create or replace function public._flat_tranches(_sub public.school_offer_subscriptions) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare
  v_cfg jsonb := coalesce(public.platform_setting('billing.flat_two_tranches', '{}'::jsonb), '{}'::jsonb);
  v_enabled boolean := coalesce((v_cfg->>'enabled')::boolean, false);
  v_free int := greatest(0, least(11, coalesce((v_cfg->>'free_months')::int, 1)));
  v_md text := coalesce(nullif(v_cfg->>'second_due', ''), '02-01');
  v_grace int := greatest(0, coalesce((public.platform_setting('billing.flat', '{}'::jsonb)->>'grace_days')::int, 5));
  v_months int := public._flat_total_months();
  v_total numeric; v_t1 numeric; v_t2 numeric; v_y int; v_due1 date; v_due2 date;
  p1 public.school_flat_payments; p2 public.school_flat_payments;
  v_val numeric; v_pend numeric; v_eff numeric;
begin
  if _sub.id is null then return jsonb_build_object('enabled', false, 'allowed', false, 'active', false); end if;
  v_total := coalesce(_sub.monthly_price, 0) * greatest(v_months - v_free, 1);
  v_t1 := ceil(v_total / 2); v_t2 := v_total - v_t1;
  v_y := split_part(_sub.academic_year, '-', 1)::int;
  begin
    v_due2 := make_date(v_y + 1, split_part(v_md, '-', 1)::int, split_part(v_md, '-', 2)::int);
  exception when others then
    v_due2 := make_date(v_y + 1, 2, 1);
  end;
  v_due1 := (_sub.created_at at time zone 'Africa/Conakry')::date;
  select * into p1 from public.school_flat_payments
   where school_id = _sub.school_id and academic_year = _sub.academic_year and period_type = 'annual_half' and tranche = 1
     and status not in ('REJECTED', 'CANCELLED') order by declared_at desc limit 1;
  select * into p2 from public.school_flat_payments
   where school_id = _sub.school_id and academic_year = _sub.academic_year and period_type = 'annual_half' and tranche = 2
     and status not in ('REJECTED', 'CANCELLED') order by declared_at desc limit 1;
  v_t1 := coalesce(p1.amount, v_t1);
  v_t2 := coalesce(p2.amount, greatest(v_total - v_t1, 0));
  v_eff := v_t1 + v_t2;
  v_val := (case when p1.status = 'VALIDATED' then p1.amount else 0 end) + (case when p2.status = 'VALIDATED' then p2.amount else 0 end);
  v_pend := (case when p1.status = 'PENDING' then p1.amount else 0 end) + (case when p2.status = 'PENDING' then p2.amount else 0 end);
  return jsonb_build_object(
    'enabled', v_enabled, 'allowed', coalesce(_sub.two_tranches, false), 'active', (p1.id is not null or p2.id is not null),
    'free_months', v_free, 'months_counted', greatest(v_months - v_free, 1), 'total', v_eff, 'grace_days', v_grace,
    'validated_amount', v_val, 'pending_amount', v_pend, 'balance', greatest(v_eff - v_val, 0),
    't1', jsonb_build_object('amount', v_t1, 'status', p1.status, 'due_date', v_due1, 'payment_id', p1.id),
    't2', jsonb_build_object('amount', v_t2, 'status', p2.status, 'due_date', v_due2, 'grace_end_date', v_due2 + v_grace, 'payment_id', p2.id),
    'next_tranche', case when p1.id is null then 1 when p2.id is null and p1.status = 'VALIDATED' then 2 else null end,
    'next_amount', case when p1.id is null then v_t1 when p2.id is null and p1.status = 'VALIDATED' then v_t2 else 0 end);
end $fn$;

-- À jour tant que la tranche 2 est validée ou que sa date limite + tolérance n'est pas dépassée
create or replace function public._flat_tranches_standing(_sub public.school_offer_subscriptions, _today date, _grace int) returns boolean
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v jsonb := public._flat_tranches(_sub);
begin
  return coalesce((v->'t1'->>'status') = 'VALIDATED', false)
     and (coalesce((v->'t2'->>'status') = 'VALIDATED', false) or _today <= (v->'t2'->>'due_date')::date + greatest(_grace, 0));
end $fn$;

-- Vue « échéancier » à 2 lignes, même format que _flat_installments_view (écrans, Fondateur et rappels inchangés)
create or replace function public._flat_tranches_view(_sub public.school_offer_subscriptions, _phase text, _grace int, _today date) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare
  v jsonb := public._flat_tranches(_sub);
  t1 numeric := (v->'t1'->>'amount')::numeric; t2 numeric := (v->'t2'->>'amount')::numeric;
  s1 text := v->'t1'->>'status'; s2 text := v->'t2'->>'status';
  d1 date := (v->'t1'->>'due_date')::date; d2 date := (v->'t2'->>'due_date')::date;
  v_val numeric := (v->>'validated_amount')::numeric; v_pend numeric := (v->>'pending_amount')::numeric; v_total numeric := (v->>'total')::numeric;
  m numeric := nullif(_sub.monthly_price, 0);
  st1 text; st2 text; v_rows jsonb; v_overdue numeric := 0; v_pay_now numeric := 0; v_min numeric := 0;
  v_next_due date := null; v_next_amt numeric := null; v_left int := 0; v_bal numeric;
begin
  st1 := case when s1 = 'VALIDATED' then 'paid' else 'pending' end;
  st2 := case when s2 = 'VALIDATED' then 'paid' when _today > d2 then 'overdue' else 'pending' end;
  v_rows := jsonb_build_array(
    jsonb_build_object('k', 0, 'seq', 0, 'kind', 'initial', 'id', null::uuid, 'due_date', d1, 'grace_end_date', d1 + _grace,
      'amount_due', t1, 'amount_paid', case when s1 = 'VALIDATED' then t1 else 0 end, 'remaining', case when s1 = 'VALIDATED' then 0 else t1 end,
      'status', st1, 'required_amount', t1, 'required_months', ceil(t1 / m), 'met', coalesce(s1 = 'VALIDATED', false)),
    jsonb_build_object('k', 1, 'seq', 1, 'kind', 'balance', 'id', null::uuid, 'due_date', d2, 'grace_end_date', d2 + _grace,
      'amount_due', t2, 'amount_paid', case when s2 = 'VALIDATED' then t2 else 0 end, 'remaining', case when s2 = 'VALIDATED' then 0 else t2 end,
      'status', st2, 'required_amount', t1 + t2, 'required_months', ceil((t1 + t2) / m), 'met', coalesce(s2 = 'VALIDATED', false)));
  v_overdue := case when st2 = 'overdue' then t2 else 0 end;
  if s1 is null then
    v_pay_now := t1; v_min := t1;
  elsif s1 = 'VALIDATED' and s2 is null then
    v_min := t2; v_pay_now := case when _today >= d2 then t2 else 0 end;
  end if;
  if s1 = 'VALIDATED' and coalesce(s2, '') <> 'VALIDATED' and d2 >= _today then v_next_due := d2; v_next_amt := t2; end if;
  v_left := case when coalesce(s2, '') <> 'VALIDATED' then 1 else 0 end;
  v_bal := greatest(v_total - v_val, 0);
  return jsonb_build_object(
    'progressive', true, 'mode', 'installments', 'projected', (s1 is null),
    'total_months', public._flat_total_months(), 'monthly_price', _sub.monthly_price,
    'first_payment_date', null::date, 'full_by', d2,
    'paid_months', floor(v_val / m), 'declared_months', floor((v_val + v_pend) / m), 'remaining_months', ceil(v_bal / m),
    'min_months', ceil(v_min / m), 'min_amount', v_min, 'rows', v_rows,
    'annual_commitment', v_total, 'paid_amount', v_val, 'pending_amount', v_pend, 'declared_amount', v_val + v_pend,
    'balance', v_bal, 'credit', 0, 'overdue_amount', v_overdue, 'pay_now', v_pay_now,
    'next_due_date', v_next_due, 'next_installment_amount', v_next_amt, 'installments_remaining', v_left,
    'last_due_date', d2, 'grace_days', _grace, 'phase', _phase, 'suspended', _phase in ('unpaid', 'overdue'),
    'annual_mode', false, 'tranche_mode', true, 'two_tranches', v);
end $fn$;

-- Surcouche ajoutée à « Mon forfait » (objet two_tranches) : même schéma que la gratuité
create or replace function public._flat_tranches_overlay(v jsonb) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v_school uuid := public.current_school_id(); v_sub public.school_offer_subscriptions;
begin
  if v is null or v_school is null or coalesce((v->>'expired')::boolean, false) or coalesce((v->>'free_access')::boolean, false) then return v; end if;
  v_sub := public._school_flat_sub(v_school);
  if v_sub.id is null then return v; end if;
  return v || jsonb_build_object('two_tranches', public._flat_tranches(v_sub));
end $fn$;

revoke all on function public._flat_tranches(public.school_offer_subscriptions) from public, anon, authenticated;
revoke all on function public._flat_tranches_standing(public.school_offer_subscriptions, date, int) from public, anon, authenticated;
revoke all on function public._flat_tranches_view(public.school_offer_subscriptions, text, int, date) from public, anon, authenticated;
revoke all on function public._flat_tranches_overlay(jsonb) from public, anon, authenticated;

-- 3) Modifications des fonctions existantes (ancres vérifiées)
create or replace function pg_temp._patch(_sig text, _old text, _new text, _marker text) returns void language plpgsql as $p$
declare v_src text;
begin
  v_src := pg_get_functiondef(_sig::regprocedure);
  if position(_marker in v_src) > 0 then return; end if;
  if position(_old in v_src) = 0 then raise exception 'PATCH_NOT_APPLIED: % :: %', _sig, left(_old, 90); end if;
  execute replace(v_src, _old, _new);
end $p$;

-- 3a) Déclaration d'un paiement : nouveau type « annual_half »
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$v_inst boolean := false; v_decl numeric; v_annual numeric; v_minpay numeric;$o$,
  $n$v_inst boolean := false; v_decl numeric; v_annual numeric; v_minpay numeric; v_tranche smallint; v_tr jsonb;$n$,
  $m$v_tranche smallint$m$);
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$if _period_type = 'annual' then$o$,
  $n$if _period_type in ('annual', 'monthly') and exists (select 1 from public.school_flat_payments x where x.school_id = v_school and x.academic_year = v_sub.academic_year
               and x.period_type = 'annual_half' and x.status not in ('REJECTED','CANCELLED')) then raise exception 'TWO_TRANCHES_ALREADY_DECLARED'; end if;
  if _period_type = 'annual' then$n$,
  $m$TWO_TRANCHES_ALREADY_DECLARED$m$);
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$elsif _period_type = 'monthly' then$o$,
  $n$elsif _period_type = 'annual_half' then
    v_tr := public._flat_tranches(v_sub);
    if not coalesce((v_tr->>'enabled')::boolean, false) or not coalesce((v_tr->>'allowed')::boolean, false) or not public._flat_uses_installments(v_sub) then
      raise exception 'TWO_TRANCHES_NOT_ENABLED';
    end if;
    perform 1 from public.school_offer_subscriptions where id = v_sub.id for update;  -- sérialise les déclarations concurrentes
    if exists (select 1 from public.school_flat_payments where school_id = v_school and academic_year = v_sub.academic_year
               and period_type = 'annual' and status not in ('REJECTED','CANCELLED')) then raise exception 'ANNUAL_ALREADY_DECLARED'; end if;
    if exists (select 1 from public.school_flat_payments where school_id = v_school and academic_year = v_sub.academic_year
               and period_type = 'monthly' and status not in ('REJECTED','CANCELLED')) then raise exception 'MONTHLY_ALREADY_DECLARED'; end if;
    v_month := null; v_mc := 1;
    if (v_tr->'t1'->>'status') is null then
      v_tranche := 1; v_amount := (v_tr->'t1'->>'amount')::numeric;
    elsif (v_tr->'t2'->>'status') is null then
      if (v_tr->'t1'->>'status') <> 'VALIDATED' then raise exception 'TRANCHE1_NOT_VALIDATED'; end if;
      v_tranche := 2; v_amount := (v_tr->'t2'->>'amount')::numeric;
    else
      raise exception 'TRANCHES_ALREADY_DECLARED';
    end if;
  elsif _period_type = 'monthly' then$n$,
  $m$elsif _period_type = 'annual_half'$m$);
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$declared_by, months_covered, is_installment)$o$, $n$declared_by, months_covered, is_installment, tranche)$n$, $m$is_installment, tranche)$m$);
select pg_temp._patch('public.declare_flat_payment(text,date,text,integer,numeric)',
  $o$trim(_payer_reference), v_uid, v_mc, v_inst)$o$, $n$trim(_payer_reference), v_uid, v_mc, v_inst, v_tranche)$n$, $m$v_mc, v_inst, v_tranche)$m$);

-- 3b) Accès : à jour si tranche 1 validée et (tranche 2 validée ou date limite + tolérance non dépassée)
select pg_temp._patch('public._flat_standing_at(uuid,date)',
  $o$if public._flat_uses_installments(v_sub) then$o$,
  $n$if coalesce((public._flat_tranches(v_sub)->>'active')::boolean, false) then
    return public._flat_tranches_standing(v_sub, _today, v_grace);
  end if;

  if public._flat_uses_installments(v_sub) then$n$,
  $m$_flat_tranches_standing$m$);

-- 3c) Échéancier mensuel : annulé quand un paiement annuel en tranches existe (comme pour l'annuel direct)
select pg_temp._patch('public.flat_rebuild_installments(uuid,date)',
  $o$x.period_type = 'annual' and x.status not in ('REJECTED','CANCELLED'))$o$,
  $n$x.period_type in ('annual','annual_half') and x.status not in ('REJECTED','CANCELLED'))$n$,
  $m$('annual','annual_half')$m$);

-- 3d) Vue d'échéancier (écrans, Fondateur, rappels)
select pg_temp._patch('public._flat_installments_view(school_offer_subscriptions)',
  $o$select coalesce(sum(amount) filter (where status = 'VALIDATED'), 0), coalesce(sum(amount) filter (where status = 'PENDING'), 0),$o$,
  $n$if coalesce((public._flat_tranches(_sub)->>'active')::boolean, false) then
    return public._flat_tranches_view(_sub, v_phase, v_grace, v_today);
  end if;
  select coalesce(sum(amount) filter (where status = 'VALIDATED'), 0), coalesce(sum(amount) filter (where status = 'PENDING'), 0),$n$,
  $m$_flat_tranches_view$m$);

-- 3e) Changement de formule : indisponible en paiement annuel (direct ou en tranches)
select pg_temp._patch('public._flat_change_calc(school_offer_subscriptions,subscription_offers)',
  $o$x.period_type = 'annual' and x.status not in ('REJECTED','CANCELLED')) then raise exception 'ANNUAL_CHANGE_UNSUPPORTED'$o$,
  $n$x.period_type in ('annual','annual_half') and x.status not in ('REJECTED','CANCELLED')) then raise exception 'ANNUAL_CHANGE_UNSUPPORTED'$n$,
  $m$('annual','annual_half')$m$);

-- 3f) Validation automatique par SMS : libellé de la notification
select pg_temp._patch('public._auto_validate_flat_by_sms(bigint)',
  $o$v_label := case when p.period_type = 'annual' then 'année ' || p.academic_year$o$,
  $n$v_label := case when p.period_type = 'annual_half' then 'tranche ' || p.tranche || '/2 de l''année ' || p.academic_year
                  when p.period_type = 'annual' then 'année ' || p.academic_year$n$,
  $m$annual_half$m$);

-- 3g) Rappels automatiques : les écoles en tranches ne reçoivent ni rappel mensuel ni « période d'essai terminée »
select pg_temp._patch('public.run_flat_billing_reminders(date)',
  $o$p.period_type = 'annual' and p.status not in ('REJECTED','CANCELLED'))$o$,
  $n$p.period_type in ('annual','annual_half') and p.status not in ('REJECTED','CANCELLED'))$n$,
  $m$('annual','annual_half')$m$);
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

-- 4) « Mon forfait » : ajoute l'objet two_tranches (la fonction d'origine est conservée sous un nom interne)
do $$
begin
  if to_regprocedure('public._my_flat_offer_status_core()') is null then
    alter function public.my_flat_offer_status() rename to _my_flat_offer_status_core;
  end if;
end $$;

create or replace function public.my_flat_offer_status() returns jsonb
language sql stable security definer set search_path to 'public' as $fn$
  select public._flat_tranches_overlay(public._my_flat_offer_status_core())
$fn$;
revoke all on function public.my_flat_offer_status() from public, anon;
grant execute on function public.my_flat_offer_status() to authenticated;
revoke all on function public._my_flat_offer_status_core() from public, anon, authenticated;

-- 5) Super Admin : activer / désactiver les 2 tranches par école, et vue d'ensemble
create or replace function public.set_school_two_tranches(_school_id uuid, _enabled boolean) returns jsonb
language plpgsql security definer set search_path to 'public' as $fn$
declare v_sub public.school_offer_subscriptions;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  v_sub := public._school_flat_sub(_school_id);
  if v_sub.id is null then raise exception 'NO_FLAT_OFFER'; end if;
  if not _enabled and coalesce((public._flat_tranches(v_sub)->>'active')::boolean, false) then raise exception 'TWO_TRANCHES_IN_USE'; end if;
  update public.school_offer_subscriptions set two_tranches = _enabled, updated_at = now() where id = v_sub.id;
  return jsonb_build_object('school_id', _school_id, 'enabled', _enabled);
end $fn$;

create or replace function public.two_tranches_overview() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v jsonb;
begin
  if auth.uid() is null or not public.is_super_admin(auth.uid()) then raise exception 'FORBIDDEN'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'school_id', x.school_id, 'school_name', sc.name, 'offer_name', s.offer_name, 'academic_year', s.academic_year,
           'allowed', s.two_tranches, 'tranches', public._flat_tranches(s)) order by sc.name), '[]'::jsonb)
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
