begin;
-- Billing belongs to the hosted service. Never grant a browser direct access.
create table public.wp_customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  customer_id text unique not null,
  created_at timestamptz not null default now()
);
create table public.wp_subscriptions (
  subscription_id text primary key,
  customer_id text not null references public.wp_customers(customer_id) on delete cascade,
  plan text not null check (plan in ('plus','creator','studio')),
  status text not null,
  paid_until timestamptz not null,
  cancel_at_end boolean not null default false,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);
create index wp_subs_customer on public.wp_subscriptions(customer_id,paid_until desc);
create table public.wp_billing_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);
create table public.wp_polls (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title_id text not null check (title_id ~ '^(series-tt[0-9]{7,10}|anime-[1-9][0-9]{0,8})$'),
  label text not null check (length(btrim(label)) between 1 and 72),
  season smallint not null check(season between 1 and 500),
  episodes smallint not null check(episodes between 1 and 1000),
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
create index wp_polls_owner on public.wp_polls(owner_id,created_at desc);
create table public.wp_poll_votes (
  poll_id uuid references public.wp_polls(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  episode smallint not null check(episode between 1 and 1000),
  score smallint not null check(score between 1 and 10),
  primary key(poll_id,user_id,episode)
);
create index wp_poll_voter on public.wp_poll_votes(user_id);
create table public.wp_clients (
  user_id uuid primary key references auth.users(id) on delete cascade,
  key_hash text unique not null check(length(key_hash)=64),
  month date not null default date_trunc('month',now())::date,
  requests integer not null default 0
);
create table public.wp_daily (
  title_id text not null,
  day date not null,
  score numeric(4,2) not null,
  votes bigint not null,
  primary key(title_id,day)
);
alter table public.wp_customers enable row level security;
alter table public.wp_subscriptions enable row level security;
alter table public.wp_billing_events enable row level security;
alter table public.wp_polls enable row level security;
alter table public.wp_poll_votes enable row level security;
alter table public.wp_clients enable row level security;
alter table public.wp_daily enable row level security;
revoke all on public.wp_customers, public.wp_subscriptions, public.wp_billing_events, public.wp_polls, public.wp_poll_votes, public.wp_clients, public.wp_daily from public, anon, authenticated;
grant select,insert on public.wp_customers to service_role;
grant select on public.wp_subscriptions,public.wp_daily to service_role;
grant select on public.wp_polls to authenticated;
grant update(closed) on public.wp_polls to authenticated;
create policy wp_polls_owner_read on public.wp_polls for select to authenticated using ((select auth.uid())=owner_id);
create policy wp_polls_owner_close on public.wp_polls for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);

-- Only the verified webhook handler can write subscription state. Reject races so the
-- caller can retrieve fresh provider state. Never order tied events by their timestamp.
create function public.wp_sync_subscription(event_key text, sub text, customer text, tier text, state text, paid_to timestamptz, ending boolean, expected bigint)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(sub,0));
  if exists(select from public.wp_billing_events where event_id=event_key) then return true; end if;
  if coalesce((select revision from public.wp_subscriptions where subscription_id=sub),0) <> expected then return false; end if;
  if exists(select from public.wp_subscriptions where subscription_id=sub and customer_id<>customer) then raise exception 'Customer mismatch'; end if;
  insert into public.wp_subscriptions(subscription_id,customer_id,plan,status,paid_until,cancel_at_end)
    values(sub,customer,tier,state,paid_to,ending)
    on conflict(subscription_id) do update set plan=excluded.plan,status=excluded.status,paid_until=excluded.paid_until,
      cancel_at_end=excluded.cancel_at_end,revision=public.wp_subscriptions.revision+1,updated_at=now();
  insert into public.wp_billing_events(event_id) values(event_key);
  return true;
end $$;
revoke all on function public.wp_sync_subscription(text,text,text,text,text,timestamptz,boolean,bigint) from public,anon,authenticated;
grant execute on function public.wp_sync_subscription(text,text,text,text,text,timestamptz,boolean,bigint) to service_role;

create function public.wp_membership() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('plan',s.plan,'until',s.paid_until,'ending',s.cancel_at_end)
 from public.wp_customers c join public.wp_subscriptions s using(customer_id)
 where c.user_id=(select auth.uid()) and s.status='active' and s.paid_until>now()
 order by case s.plan when 'studio' then 3 when 'creator' then 2 else 1 end desc limit 1),'{"plan":"free"}'::jsonb)
 || jsonb_build_object('customer',exists(select from public.wp_customers where user_id=(select auth.uid())))
$$;
revoke all on function public.wp_membership() from public,anon;
grant execute on function public.wp_membership() to authenticated;

create function public.wp_create_poll(media text, caption text, season_number int, episode_count int)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); result uuid; n int;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,1));
  select count(*) into n from public.wp_polls where owner_id=uid;
  if n>=1 and public.wp_membership()->>'plan' not in ('creator','studio') then raise exception 'Creator required'; end if;
  if n>=500 then raise exception 'Campaign limit'; end if;
  insert into public.wp_polls(owner_id,title_id,label,season,episodes) values(uid,media,btrim(caption),season_number,episode_count) returning id into result;
  return result;
end $$;
revoke all on function public.wp_create_poll(text,text,int,int) from public,anon;
grant execute on function public.wp_create_poll(text,text,int,int) to authenticated;

create function public.wp_poll(poll uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'title_id',p.title_id,'label',p.label,'season',p.season,'episodes',p.episodes,
   'closed',p.closed,'owner',coalesce(p.owner_id=(select auth.uid()),false),
   'voters',(select count(distinct user_id) from public.wp_poll_votes where poll_id=p.id),
   'scores',coalesce((select jsonb_object_agg(v.episode,jsonb_build_object('mean',v.mean,'count',v.votes,'mine',v.mine))
    from (select episode,round(avg(score),2) as mean,count(*) as votes, max(score) filter(where user_id=(select auth.uid())) as mine
      from public.wp_poll_votes where poll_id=p.id group by episode) v),'{}'::jsonb))
 from public.wp_polls p where p.id=poll
$$;
revoke all on function public.wp_poll(uuid) from public;
grant execute on function public.wp_poll(uuid) to anon,authenticated;

create function public.wp_poll_vote(poll uuid, ep int, vote int) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required'; end if;
  perform from public.wp_polls where id=poll and not closed and ep between 1 and episodes for share;
  if not found then raise exception 'Vote unavailable'; end if;
  if vote=0 then delete from public.wp_poll_votes where poll_id=poll and user_id=uid and episode=ep;
  else insert into public.wp_poll_votes(poll_id,user_id,episode,score) values(poll,uid,ep,vote)
   on conflict(poll_id,user_id,episode) do update set score=excluded.score;
  end if;
end $$;
revoke all on function public.wp_poll_vote(uuid,int,int) from public,anon;
grant execute on function public.wp_poll_vote(uuid,int,int) to authenticated;

-- Only the digest of each Studio token is persisted. Rotation preserves usage.
create function public.wp_set_key(digest text) returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or (digest is not null and (public.wp_membership()->>'plan'<>'studio' or digest !~ '^[a-f0-9]{64}$')) then raise exception 'Studio required'; end if;
  insert into public.wp_clients(user_id,key_hash) values(auth.uid(),coalesce(digest,replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','')))
    on conflict(user_id) do update set key_hash=excluded.key_hash;
end $$;
revoke all on function public.wp_set_key(text) from public,anon;
grant execute on function public.wp_set_key(text) to authenticated;

create function public.wp_consume(digest text) returns integer language plpgsql security definer set search_path='' as $$
declare remaining int; current_month date := date_trunc('month',now())::date;
begin
  update public.wp_clients k set month=current_month,requests=(case when k.month=current_month then k.requests else 0 end)+1
  where k.key_hash=digest and (k.month<>current_month or k.requests<200000)
    and exists(select from public.wp_customers c join public.wp_subscriptions s using(customer_id) where c.user_id=k.user_id and s.plan='studio' and s.status='active' and s.paid_until>now())
  returning 200000-requests into remaining;
  if remaining is null and exists(select from public.wp_clients k join public.wp_customers c using(user_id)
    join public.wp_subscriptions s using(customer_id) where k.key_hash=digest and s.plan='studio'
    and s.status='active' and s.paid_until>now() and k.requests>=200000 and k.month=current_month)
    then return -1; end if;
  return remaining;
end $$;
revoke all on function public.wp_consume(text) from public,anon,authenticated;
grant execute on function public.wp_consume(text) to service_role;

-- Daily community aggregates only. Skip small groups and never backfill invented scores.
create function public.wp_track_average() returns trigger language plpgsql security definer set search_path='' as $$
declare media text := coalesce(new.title_id,old.title_id);
begin
  if tg_op='UPDATE' and (old.title_id,old.season,old.episode) is distinct from (new.title_id,new.season,new.episode) then
    raise exception 'Immutable vote target';
  end if;
  if coalesce(new.season,old.season)=0 then
    perform pg_advisory_xact_lock(hashtextextended(media,2));
    delete from public.wp_daily where title_id=media and day=current_date;
    insert into public.wp_daily(title_id,day,score,votes)
    select media,current_date,round(avg(score),2),count(*) from public.wp_votes
    where title_id=media and season=0 and episode=0 having count(*)>=5
    on conflict(title_id,day) do update set score=excluded.score,votes=excluded.votes;
  end if;
  return null;
end $$;
revoke all on function public.wp_track_average() from public,anon,authenticated;
create trigger wp_track_average after insert or update or delete on public.wp_votes for each row execute function public.wp_track_average();
commit;
