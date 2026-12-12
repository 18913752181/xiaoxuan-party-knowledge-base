-- Explicitly bind one Mini Program identity to the same website account so
-- favorites, download history and membership all use the existing user_id.
create table if not exists public.miniprogram_library_bindings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  miniprogram_openid text not null unique,
  unionid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists miniprogram_library_bindings_unionid_idx
  on public.miniprogram_library_bindings (unionid)
  where unionid is not null;

alter table public.miniprogram_library_bindings enable row level security;
revoke all on public.miniprogram_library_bindings from public, anon, authenticated;
grant all on public.miniprogram_library_bindings to service_role;

comment on table public.miniprogram_library_bindings is
  '微信小程序身份与小宣网站 Supabase 用户绑定；仅服务端 service_role 可访问。';
