begin;
alter table public.material_purchase_orders drop constraint if exists material_purchase_orders_amount_total_check;
alter table public.material_purchase_orders add constraint material_purchase_orders_amount_total_check check (
  (bundle_key is null and bundle_slugs is null and amount_total in (390, 490)) or
  (bundle_key is not null and bundle_slugs is not null and cardinality(bundle_slugs) > 0
    and first_slug = any(bundle_slugs)
    and ((bundle_key in ('election', 'secretary-report', 'organizational-life') and amount_total = 2990) or
         (bundle_key in ('party-development', 'democratic-life') and amount_total = 3990)))
);
commit;
