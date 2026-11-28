begin;

create table public.production_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  daily_requests integer not null default 60 check (daily_requests between 1 and 1000),
  daily_ai_calls integer not null default 10 check (daily_ai_calls between 0 and 500),
  weights jsonb not null default '{"authority":30,"practicality":35,"recency":20,"completeness":15}'
);
insert into public.production_settings(id) values(true);

create table public.production_sources (
  id text primary key,
  name text not null,
  hosts text[] not null,
  seeds text[] not null default '{}',
  mode text not null default 'manual' check (mode in ('manual','public_metadata')),
  enabled boolean not null default false,
  access_evidence text not null default '',
  access_checked_at timestamptz,
  interval_seconds integer not null default 5 check (interval_seconds between 5 and 3600),
  max_pages integer not null default 10 check (max_pages between 1 and 30),
  next_run_at timestamptz not null default now()
);
insert into public.production_sources(id,name,hosts,seeds,mode,access_evidence,access_checked_at) values
 ('12371','共产党员网',array['www.12371.cn','news.12371.cn','fuwu.12371.cn'],array['https://www.12371.cn/special/dnfg/'],'public_metadata','公开栏目元数据；每次请求仍需核对 robots。https://www.12371.cn/robots.txt',now()),
 ('people','中国共产党新闻网',array['cpc.people.com.cn'],array['https://cpc.people.com.cn/'],'manual','自动访问条件待人工确认',null),
 ('tjnu','天津师范大学党委组织部',array['zzb.tjnu.edu.cn'],array['https://zzb.tjnu.edu.cn/cybg.htm'],'public_metadata','公开栏目小样本采集验证通过；运行时检查 robots。',now()),
 ('gduf','广东金融学院党委组织部',array['zzb.gduf.edu.cn'],array['https://zzb.gduf.edu.cn/xgxz/3.htm'],'public_metadata','公开栏目小样本采集验证通过；运行时检查 robots。',now()),
 ('bjszjggw','北京市直机关党建',array['www.bjszjggw.gov.cn'],array['https://www.bjszjggw.gov.cn/res/bulletin/1017_13115/1734773512079.html'],'manual','人工导入公开实务资源线索',null),
 ('gwsoso','公文搜',array['www.gwsoso.com','gwsoso.com'],array['https://www.gwsoso.com/'],'manual','人工导入链接及合法元数据；自动访问条件和商业许可待确认',null);

create table public.production_candidates (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.production_sources(id),
  url text not null unique,
  title text not null,
  publisher text not null default '',
  published_date text not null default '',
  summary text not null default '',
  file_type text not null default '',
  category text not null default '党内法规制度与实务指导',
  topic text not null default '支部建设',
  tags text[] not null default '{}',
  line text not null default 'knowledge' check (line in ('knowledge','material')),
  rights text not null default 'unknown' check (rights in ('unknown','index_only','original','commercial_licensed')),
  rights_evidence text not null default '',
  policy_status text not null default 'unverified' check (policy_status in ('unverified','verified','outdated')),
  policy_basis text not null default '',
  policy_checked_at timestamptz,
  scores jsonb not null default '{}',
  score numeric not null default 0,
  analysis text not null default '',
  analysis_method text not null default 'rules',
  content_hash text not null default '',
  duplicate_of text not null default '',
  status text not null default 'pending' check (status in ('pending','returned','deferred','rejected','approved','publishing','published')),
  revision integer not null default 1,
  reviewed_revision integer,
  reviewer_id uuid references auth.users(id),
  reviewed_at timestamptz,
  staged_file jsonb,
  material_slug text unique,
  publish_token uuid,
  publish_started_at timestamptz,
  discovered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index production_candidates_review_idx on public.production_candidates(status,score desc);
create index production_candidates_hash_idx on public.production_candidates(content_hash);

create table public.production_tasks (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  kind text not null check(kind in ('discover','analyze','monitor','weekly')),
  payload jsonb not null default '{}',
  status text not null default 'pending' check(status in ('pending','running','done','failed','paused')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index production_tasks_due_idx on public.production_tasks(status,available_at);

create table public.production_events (
  id bigint generated always as identity primary key,
  candidate_id uuid references public.production_candidates(id),
  task_id uuid references public.production_tasks(id),
  actor_id uuid references auth.users(id),
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table public.production_usage (
  day date primary key,
  requests integer not null default 0,
  ai_calls integer not null default 0,
  discoveries integer not null default 0
);

create function public.production_add_discovery(p_source text,p_url text,p_title text,p_line text)
returns boolean language plpgsql security definer set search_path=public as $$
declare d date := (now() at time zone 'Asia/Shanghai')::date; used integer; candidate_id uuid;
begin
  if not exists(select 1 from production_settings where id and enabled) then return false; end if;
  if not exists(select 1 from production_sources where id=p_source and enabled and mode='public_metadata') then return false; end if;
  insert into production_usage(day) values(d) on conflict do nothing;
  select discoveries into used from production_usage where day=d for update;
  if exists(select 1 from production_candidates where url=p_url) then return true; end if;
  if used>=20 then return false; end if;
  insert into production_candidates(source_id,url,title,line) values(p_source,p_url,p_title,p_line)
    on conflict(url) do nothing returning id into candidate_id;
  if candidate_id is not null then
    update production_usage set discoveries=discoveries+1 where day=d;
    insert into production_tasks(dedupe_key,kind,payload)
      values('analyze:'||candidate_id::text||':1','analyze',jsonb_build_object('candidate_id',candidate_id));
    insert into production_events(candidate_id,action,detail)
      values(candidate_id,'discovered',jsonb_build_object('url',p_url,'title',p_title));
  end if;
  return true;
end $$;

-- Atomic daily quota reservation. A failed call still consumes its reservation.
create function public.production_reserve(p_kind text) returns boolean
language plpgsql security definer set search_path=public as $$
declare d date := (now() at time zone 'Asia/Shanghai')::date; u production_usage%rowtype; s production_settings%rowtype;
begin
  if p_kind not in ('request','ai') then raise exception 'invalid_budget'; end if;
  select * into s from production_settings where id;
  if not s.enabled then return false; end if;
  insert into production_usage(day) values(d) on conflict do nothing;
  select * into u from production_usage where day=d for update;
  if p_kind='request' then
    if u.requests>=s.daily_requests then return false; end if;
    update production_usage set requests=requests+1 where day=d;
  else
    if u.ai_calls>=s.daily_ai_calls then return false; end if;
    update production_usage set ai_calls=ai_calls+1 where day=d;
  end if;
  return true;
end $$;

create function public.production_schedule() returns void
language plpgsql security definer set search_path=public as $$
declare s production_sources%rowtype; d text := to_char(now() at time zone 'Asia/Shanghai','YYYY-MM-DD');
begin
  if not exists(select 1 from production_settings where id and enabled) then return; end if;
  for s in select * from production_sources where enabled and mode='public_metadata' and access_checked_at is not null and next_run_at<=now() for update skip locked loop
    insert into production_tasks(dedupe_key,kind,payload)
    values('discover:'||s.id||':'||d,'discover',jsonb_build_object('source_id',s.id)) on conflict do nothing;
    update production_sources set next_run_at=now()+interval '1 day' where id=s.id;
  end loop;
  insert into production_tasks(dedupe_key,kind) values('monitor:'||d,'monitor') on conflict do nothing;
  insert into production_tasks(dedupe_key,kind) values('weekly:'||to_char(now() at time zone 'Asia/Shanghai','IYYY-IW'),'weekly') on conflict do nothing;
end $$;

create function public.production_claim() returns setof public.production_tasks
language plpgsql security definer set search_path=public as $$
declare t production_tasks%rowtype;
begin
  if not exists(select 1 from production_settings where id and enabled) then return; end if;
  update production_tasks set status='failed',last_error='lease_expired',lease_token=null
    where status='running' and lease_until<now() and attempts>=3;
  select * into t from production_tasks
    where ((status='pending' and available_at<=now()) or (status='running' and lease_until<now())) and attempts<3
    order by available_at,created_at for update skip locked limit 1;
  if not found then return; end if;
  return query update production_tasks set status='running',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '15 minutes'
    where id=t.id returning *;
end $$;

-- All review transitions are revision-bound and audited in the same transaction.
create function public.production_review(p_id uuid,p_revision integer,p_actor uuid,p_action text,p_changes jsonb default '{}',p_confirm jsonb default '{}')
returns public.production_candidates
language plpgsql security definer set search_path=public as $$
declare c production_candidates%rowtype;
begin
  if not exists(select 1 from profiles where id=p_actor and is_admin) then raise exception 'admin_required'; end if;
  select * into c from production_candidates where id=p_id for update;
  if not found or c.revision<>p_revision then raise exception 'revision_conflict'; end if;
  if c.status in ('publishing','published') then raise exception 'withdraw_before_edit'; end if;
  if p_action='edit' then
    update production_candidates set
      title=coalesce(p_changes->>'title',title),summary=coalesce(p_changes->>'summary',summary),
      publisher=coalesce(p_changes->>'publisher',publisher),published_date=coalesce(p_changes->>'published_date',published_date),
      category=coalesce(p_changes->>'category',category),topic=coalesce(p_changes->>'topic',topic),
      line=coalesce(p_changes->>'line',line),rights=coalesce(p_changes->>'rights',rights),
      rights_evidence=coalesce(p_changes->>'rights_evidence',rights_evidence),
      policy_status=coalesce(p_changes->>'policy_status',policy_status),policy_basis=coalesce(p_changes->>'policy_basis',policy_basis),
      policy_checked_at=case when p_changes->>'policy_status'='verified' then now() else policy_checked_at end,
      staged_file=case when p_changes ? 'staged_file' then p_changes->'staged_file' else staged_file end,
      revision=revision+1,status='pending',reviewed_revision=null,reviewed_at=null,reviewer_id=null,updated_at=now()
    where id=p_id returning * into c;
  elsif p_action='approve' then
    if length(trim(c.title))<2 or length(trim(c.summary))<20 then raise exception 'reviewed_summary_required'; end if;
    if coalesce((p_confirm->>'content')::boolean,false) is not true or coalesce((p_confirm->>'rights')::boolean,false) is not true then raise exception 'confirmation_required'; end if;
    if c.duplicate_of<>'' and coalesce((p_confirm->>'duplicate')::boolean,false) is not true then raise exception 'duplicate_confirmation_required'; end if;
    if c.line='material' and (c.rights not in ('original','commercial_licensed') or length(c.rights_evidence)<5 or c.policy_status<>'verified' or length(c.policy_basis)<5 or c.staged_file is null or coalesce((p_confirm->>'policy')::boolean,false) is not true) then raise exception 'material_review_required'; end if;
    if c.line='knowledge' and c.rights not in ('index_only','original','commercial_licensed') then raise exception 'index_rights_required'; end if;
    if c.policy_status='outdated' then raise exception 'outdated_policy'; end if;
    update production_candidates set status='approved',reviewed_revision=revision,reviewer_id=p_actor,reviewed_at=now(),updated_at=now() where id=p_id returning * into c;
  elsif p_action in ('return','defer','reject') then
    update production_candidates set status=case p_action when 'return' then 'returned' when 'defer' then 'deferred' else 'rejected' end,
      reviewed_revision=null,reviewer_id=p_actor,reviewed_at=now(),updated_at=now() where id=p_id returning * into c;
  else raise exception 'invalid_review_action';
  end if;
  insert into production_events(candidate_id,actor_id,action,detail) values(p_id,p_actor,p_action,jsonb_build_object('revision',c.revision,'confirm',p_confirm,'changes',p_changes));
  return c;
end $$;

create function public.production_publish_claim(p_id uuid,p_revision integer,p_actor uuid) returns public.production_candidates
language plpgsql security definer set search_path=public as $$
declare c production_candidates%rowtype;
begin
  if not exists(select 1 from profiles where id=p_actor and is_admin) then raise exception 'admin_required'; end if;
  select * into c from production_candidates where id=p_id for update;
  if not found or c.revision<>p_revision or c.reviewed_revision is distinct from c.revision then raise exception 'review_required'; end if;
  if c.line='knowledge' then raise exception 'policy_reference_only'; end if;
  if c.status='published' then return c; end if;
  if c.status<>'approved' and not(c.status='publishing' and c.publish_started_at<now()-interval '5 minutes') then raise exception 'publish_busy_or_unapproved'; end if;
  update production_candidates set status='publishing',publish_token=gen_random_uuid(),publish_started_at=now(),material_slug=coalesce(material_slug,'production-'||id::text) where id=p_id returning * into c;
  insert into production_events(candidate_id,actor_id,action) values(p_id,p_actor,'publish_claim');
  return c;
end $$;

do $$
declare t text; f record;
begin
  foreach t in array array['production_settings','production_sources','production_candidates','production_tasks','production_events','production_usage'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update on public.%I to service_role',t);
  end loop;
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'production\_%' escape '\' loop
    execute format('revoke all on function %s from public,anon,authenticated',f.signature);
    execute format('grant execute on function %s to service_role',f.signature);
  end loop;
end $$;
grant usage,select on sequence public.production_events_id_seq to service_role;
commit;
