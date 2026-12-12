create table if not exists public.daily_site_visitors (
  visit_date date not null,
  visitor_id uuid not null,
  primary key (visit_date, visitor_id)
);
alter table public.daily_site_visitors enable row level security;
revoke all on public.daily_site_visitors from anon, authenticated;
grant select, insert on public.daily_site_visitors to service_role;


create or replace function public.business_daily_visit_counts(from_date date, to_date date)
returns table (visit_date date, visitors bigint)
language sql stable security invoker set search_path = public
as $$
  select v.visit_date, count(*) as visitors
  from public.daily_site_visitors v
  where v.visit_date between from_date and to_date
  group by v.visit_date
  order by v.visit_date;
$$;
revoke all on function public.business_daily_visit_counts(date, date) from public, anon, authenticated;
grant execute on function public.business_daily_visit_counts(date, date) to service_role;
