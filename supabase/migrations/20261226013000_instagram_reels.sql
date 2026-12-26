-- Server-only, owner-scoped. No video blobs or Instagram tokens in the browser.
create table public.wp_reel_accounts (
  owner uuid primary key references auth.users(id) on delete cascade,
  instagram_id text not null unique,
  username text not null,
  sealed_token text not null,
  insights boolean not null default false,
  expires_at timestamptz not null,
  refresh_at timestamptz
);
create index wp_reel_token_due on public.wp_reel_accounts(refresh_at) where refresh_at is not null;
create table public.wp_reel_jobs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  instagram_id text,
  config jsonb not null check(jsonb_typeof(config)='object' and octet_length(config::text)<24576),
  revision uuid not null default gen_random_uuid(),
  status text not null default 'draft' check(status in ('draft','active','paused','done','failed')),
  next_at timestamptz,
  last_title text,
  lock_until timestamptz,
  updated_at timestamptz not null default now(),
  check ((status='active')=(next_at is not null)),
  check (status<>'active' or instagram_id is not null)
);
create index wp_reel_jobs_owner on public.wp_reel_jobs(owner,updated_at desc);
create index wp_reel_jobs_due on public.wp_reel_jobs(next_at) where status='active';
-- A receipt survives removal of the schedule. The same slot can never be sent twice.
create table public.wp_reel_events (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  schedule_id uuid not null,
  scheduled_at timestamptz not null,
  name text not null,
  instagram_id text not null,
  username text not null,
  title text,
  status text not null check(status in ('preparing','publishing','published','failed','skipped','uncertain')),
  reason text,
  media_id text unique,
  permalink text,
  metrics jsonb not null default '{}',
  measured_at timestamptz,
  measure_at timestamptz,
  unique(schedule_id,scheduled_at)
);
create index wp_reel_events_owner on public.wp_reel_events(owner,scheduled_at desc);
create index wp_reel_measure_due on public.wp_reel_events(measure_at) where measure_at is not null;

-- A one-use ticket lets cron wake a sleeping app only when work is due.
create table public.wp_reel_wake (
  singleton boolean primary key default true check(singleton),
  ticket uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.wp_reel_accounts enable row level security;
alter table public.wp_reel_jobs enable row level security;
alter table public.wp_reel_events enable row level security;
alter table public.wp_reel_wake enable row level security;
revoke all on public.wp_reel_accounts, public.wp_reel_jobs, public.wp_reel_events, public.wp_reel_wake from public, anon, authenticated;
grant select,insert,update,delete on public.wp_reel_accounts, public.wp_reel_jobs, public.wp_reel_events to service_role;
grant select,delete on public.wp_reel_wake to service_role;

create function public.wp_reel_paid(member uuid) returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select from public.wp_customers c join public.wp_subscriptions s using(customer_id)
    where c.user_id=member and s.status='active' and s.plan in ('plus','creator','studio') and s.paid_until>now())
$$;

-- Final gate, after video rendering and container processing. Atomically authorize
-- one attempt on the exact revision/account the member confirmed.
create function public.wp_reel_publish_gate(receipt uuid, expected uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  update public.wp_reel_events e set status='publishing'
    from public.wp_reel_jobs j join public.wp_reel_accounts a on a.owner=j.owner and a.instagram_id=j.instagram_id
    where e.id=receipt and j.id=e.schedule_id and e.owner=j.owner and e.instagram_id=j.instagram_id
      and e.status='preparing' and j.status='active' and j.revision=expected
      and j.next_at=e.scheduled_at and j.lock_until>now() and a.expires_at>now() and public.wp_reel_paid(j.owner);
  return found;
end $$;
revoke all on function public.wp_reel_paid(uuid), public.wp_reel_publish_gate(uuid,uuid) from public,anon,authenticated;
grant execute on function public.wp_reel_paid(uuid), public.wp_reel_publish_gate(uuid,uuid) to service_role;
