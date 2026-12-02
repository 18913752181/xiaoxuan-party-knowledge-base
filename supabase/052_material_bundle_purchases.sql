begin;
alter table public.material_purchase_orders
  add column if not exists bundle_key text,
  add column if not exists bundle_slugs text[];
alter table public.material_purchase_orders drop constraint if exists material_purchase_orders_amount_total_check;
alter table public.material_purchase_orders add constraint material_purchase_orders_amount_total_check check (
  (bundle_key is null and bundle_slugs is null and amount_total in (390, 490)) or
  (bundle_key is not null and bundle_slugs is not null and cardinality(bundle_slugs) > 0
    and first_slug = any(bundle_slugs)
    and ((bundle_key = 'election' and amount_total = 2990) or
         (bundle_key = 'party-development' and amount_total = 3990)))
);
create unique index if not exists material_purchase_bundle_active_idx
  on public.material_purchase_orders(user_id, bundle_key)
  where status in ('pending', 'paid') and bundle_key is not null;

create or replace function public.material_purchase_access(p_user_id uuid, p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'owned', coalesce(bool_or(first_slug = p_slug or second_slug = p_slug or p_slug = any(bundle_slugs)), false),
    'remaining', count(*) filter (where amount_total = 490 and second_slug is null)
  )
  from public.material_purchase_orders where user_id = p_user_id and status = 'paid';
$$;
commit;
