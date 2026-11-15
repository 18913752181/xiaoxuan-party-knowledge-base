-- Secure one-time link between an authenticated website administrator and their Mini Program identity.
-- The mapping is server-only; no RLS policies are intentionally exposed to clients.
create table if not exists public.miniprogram_admin_bindings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  miniprogram_openid text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.miniprogram_admin_bindings enable row level security;

comment on table public.miniprogram_admin_bindings is
  'Website-admin to WeChat Mini Program identity bindings. Only server-side service-role access is permitted.';
