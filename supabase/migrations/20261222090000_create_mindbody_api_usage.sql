-- Hourly count of billed Mindbody Public API calls made by the website,
-- by website route, Mindbody endpoint and caller kind (browser, app, bot,
-- cron). Written only by the server with the service role key.
create table if not exists public.mindbody_api_usage (
  hour timestamptz not null,
  route text not null,
  endpoint text not null,
  caller text not null,
  calls integer not null default 0,
  primary key (hour, route, endpoint, caller)
);

alter table public.mindbody_api_usage enable row level security;

create or replace function public.record_mindbody_api_usage(rows jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.mindbody_api_usage (hour, route, endpoint, caller, calls)
  select (r->>'hour')::timestamptz, left(r->>'route', 120), left(r->>'endpoint', 120), left(r->>'caller', 20), (r->>'calls')::int
  from jsonb_array_elements(rows) r
  on conflict (hour, route, endpoint, caller)
  do update set calls = public.mindbody_api_usage.calls + excluded.calls;
$$;

revoke all on function public.record_mindbody_api_usage(jsonb) from public, anon, authenticated;
grant execute on function public.record_mindbody_api_usage(jsonb) to service_role;
