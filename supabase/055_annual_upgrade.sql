begin;
alter table public.membership_orders
  add column if not exists upgrade_sources text[],
  add column if not exists upgrade_expires_at timestamptz;

-- A quote is read-only. Providing an order number reserves the same purchases
-- and creates the membership order under a per-account transaction lock.
create or replace function public.annual_upgrade(
  p_user uuid, p_price integer, p_order text default null,
  p_email text default null, p_description text default null
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  current_time_utc timestamptz;
  purchase_day date;
  sources text[];
  credit integer := 0;
  deadline timestamptz;
  expires_at timestamptz;

begin
  if p_order is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  end if;
  current_time_utc := clock_timestamp();
  with eligible as (
    select m.out_trade_no, m.amount_total, m.paid_at,
           (m.paid_at at time zone 'Asia/Shanghai')::date as local_day
    from material_purchase_orders m
    where m.user_id = p_user and m.status = 'paid' and m.bundle_key is null
      and m.amount_total in (390,490)
      and m.paid_at <= current_time_utc and m.paid_at > current_time_utc - interval '168 hours'
      and not exists (
        select 1 from membership_orders a where a.user_id = p_user and a.plan_code = 'annual'
          and a.status in ('paid','refunded') and a.paid_at >= m.paid_at
      )
      and not exists (
        select 1 from membership_orders a where a.user_id = p_user
          and m.out_trade_no = any(a.upgrade_sources)
          and (a.status in ('paid','refunded') or
            (a.status = 'pending' and a.upgrade_expires_at + interval '5 minutes' > current_time_utc))
      )
  )
  select local_day, array_agg(out_trade_no order by paid_at), sum(amount_total),
         min(paid_at) + interval '168 hours'
  into purchase_day, sources, credit, deadline
  from eligible group by local_day order by local_day desc limit 1;
  credit := least(coalesce(credit, 0), p_price - 1);
  if credit > 0 then
    expires_at := least(deadline, current_time_utc + interval '2 hours');
  end if;
  if p_order is not null then
    if exists (select 1 from membership_orders where user_id = p_user and status = 'pending'
        and upgrade_expires_at + interval '5 minutes' > current_time_utc) then
      return jsonb_build_object('error','已有抵扣订单待支付，请完成支付或取消原订单后再试。');
    end if;
    if expires_at <= current_time_utc + interval '2 minutes' then
      return jsonb_build_object('error','抵扣即将到期，请稍后刷新价格。');
    end if;
    insert into membership_orders(out_trade_no,user_id,email,plan_code,description,amount_total,upgrade_sources,upgrade_expires_at)
    values(p_order,p_user,p_email,'annual',p_description,p_price-credit,sources,expires_at);

  end if;
  return jsonb_build_object('amountTotal',p_price-credit,'discount',credit,'purchaseDay',purchase_day,
    'deadline',deadline,'expiresAt',expires_at,'today', (current_time_utc at time zone 'Asia/Shanghai')::date);
end;
$$;
revoke all on function public.annual_upgrade(uuid,integer,text,text,text) from public, anon, authenticated;
grant execute on function public.annual_upgrade(uuid,integer,text,text,text) to service_role;
commit;
