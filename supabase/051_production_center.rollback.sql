-- Back up module data and withdraw its published nodes before explicitly approving this rollback.
begin;
drop function if exists public.production_publish_claim(uuid,integer,uuid);
drop function if exists public.production_review(uuid,integer,uuid,text,jsonb,jsonb);
drop function if exists public.production_claim();
drop function if exists public.production_schedule();
drop function if exists public.production_reserve(text);
drop function if exists public.production_add_discovery(text,text,text,text);
drop table if exists public.production_events,public.production_tasks,public.production_candidates,public.production_sources,public.production_settings,public.production_usage;
commit;
