begin;
create table public.wp_votes (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title_id text not null check (title_id ~ '^((series|movie)-tt[0-9]{7,10}|(tv|game|anime)-[1-9][0-9]{0,8})$'),
 season integer not null default 0,
 episode integer not null default 0,
 score smallint not null check (score between 1 and 10),
 primary key(user_id,title_id,season,episode),
 check ((season=0 and episode=0) or (title_id ~ '^(series|tv|anime)-' and season between 1 and 500 and episode between 1 and 10000))
);
create index wp_votes_title on public.wp_votes(title_id,season,episode);
alter table public.wp_votes enable row level security;
revoke all on public.wp_votes from public, anon, authenticated;
grant select,insert,update,delete on public.wp_votes to authenticated;
create policy wp_own_votes on public.wp_votes for all to authenticated
using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create function public.wp_scores(media text)
returns table(season integer,episode integer,score numeric,votes bigint)
language sql stable security definer set search_path=''
as $$
 select v.season,v.episode,round(avg(v.score),2),count(*)
 from public.wp_votes v where v.title_id=media
 group by v.season,v.episode order by v.season,v.episode
$$;
revoke all on function public.wp_scores(text) from public;
grant execute on function public.wp_scores(text) to anon,authenticated;
commit;
