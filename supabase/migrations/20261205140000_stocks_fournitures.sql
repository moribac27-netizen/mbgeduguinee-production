-- GESTION DES STOCKS ET FOURNITURES — module ajouté, aucune table existante modifiée.
--  * stock_items     : articles (fournitures, produits d'entretien, matériel…) avec seuil d'alerte
--  * stock_movements : journal des mouvements (entrées, sorties, ajustements) — jamais modifié ni supprimé
--  * stock_levels    : vue des quantités en stock (droits de l'utilisateur appliqués)
-- Retour arrière : drop view stock_levels; drop table stock_movements, stock_items; drop function stock_can_manage.
-- Idempotent. Aucune donnée existante touchée.

create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null default public.current_school_id() references public.schools(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 150),
  category text check (category is null or length(category) <= 80),
  unit text not null default 'pièce' check (length(btrim(unit)) between 1 and 30),
  min_quantity numeric(12,2) not null default 0 check (min_quantity >= 0),
  unit_cost numeric(14,2) check (unit_cost is null or unit_cost >= 0),
  location text check (location is null or length(location) <= 100),
  notes text check (notes is null or length(notes) <= 2000),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists stock_items_school_name_uq on public.stock_items (school_id, lower(btrim(name)));

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  item_id uuid not null references public.stock_items(id) on delete restrict,
  kind text not null check (kind in ('entree','sortie','ajustement')),
  qty_delta numeric(12,2) not null check (qty_delta <> 0),
  unit_cost numeric(14,2) check (unit_cost is null or unit_cost >= 0),
  supplier text check (supplier is null or length(supplier) <= 150),
  reason text check (reason is null or length(reason) <= 150),
  reference text check (reference is null or length(reference) <= 100),
  note text check (note is null or length(note) <= 1000),
  occurred_on date not null default current_date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'entree' and qty_delta > 0) or (kind = 'sortie' and qty_delta < 0) or kind = 'ajustement')
);
create index if not exists stock_movements_item_idx on public.stock_movements (item_id, occurred_on desc);
create index if not exists stock_movements_school_idx on public.stock_movements (school_id, occurred_on desc);

create or replace function public.stock_can_manage()
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select public.is_super_admin(auth.uid()) or public.is_direction(auth.uid())
      or public.has_any_role(auth.uid(), array['comptable','secretariat'])
$function$;
revoke execute on function public.stock_can_manage() from public, anon;
grant execute on function public.stock_can_manage() to authenticated;

-- Garde-fou : école de l'article, pas de stock négatif, auteur et date non falsifiables.
create or replace function public.stock_movement_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare it record; cur numeric;
begin
  select id, school_id, active into it from public.stock_items where id = new.item_id for update;
  if it.id is null then raise exception 'Article introuvable'; end if;
  new.school_id := it.school_id;
  new.created_by := auth.uid();
  select coalesce(sum(qty_delta), 0) into cur from public.stock_movements where item_id = new.item_id;
  if cur + new.qty_delta < 0 then
    raise exception 'Stock insuffisant : % disponible(s)', cur;
  end if;
  return new;
end $function$;
drop trigger if exists stock_movement_guard on public.stock_movements;
create trigger stock_movement_guard before insert on public.stock_movements
  for each row execute function public.stock_movement_guard();

create or replace view public.stock_levels with (security_invoker = true) as
  select i.id, i.school_id, i.name, i.category, i.unit, i.min_quantity, i.unit_cost, i.location, i.notes, i.active, i.created_at,
         coalesce(sum(m.qty_delta), 0)::numeric(12,2) as quantity
  from public.stock_items i left join public.stock_movements m on m.item_id = i.id
  group by i.id;

alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;
revoke all on public.stock_items, public.stock_movements, public.stock_levels from anon;
grant select, insert, update, delete on public.stock_items to authenticated;
grant select, insert on public.stock_movements to authenticated;
grant select on public.stock_levels to authenticated;

drop policy if exists stock_items_read on public.stock_items;
create policy stock_items_read on public.stock_items for select to authenticated using (public.stock_can_manage());
drop policy if exists stock_items_write on public.stock_items;
create policy stock_items_write on public.stock_items for all to authenticated
  using (public.stock_can_manage()) with check (public.stock_can_manage() and school_id = public.current_school_id());
drop policy if exists stock_movements_read on public.stock_movements;
create policy stock_movements_read on public.stock_movements for select to authenticated using (public.stock_can_manage());
drop policy if exists stock_movements_insert on public.stock_movements;
create policy stock_movements_insert on public.stock_movements for insert to authenticated with check (public.stock_can_manage());

do $$
declare t text;
begin
  foreach t in array array['stock_items','stock_movements'] loop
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
