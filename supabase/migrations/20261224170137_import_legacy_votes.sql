begin;
set local lock_timeout = '4s';

-- Legacy scores range from 0.1 to 10. Refuse extra precision instead of rounding it.
alter table public.wp_votes
  -- Some TVmaze shows use the broadcast year as their season number.
  drop constraint wp_votes_check,
  add constraint wp_votes_check check ((season=0 and episode=0) or
    (title_id ~ '^(series|tv|anime)-' and season between 1 and 9999 and episode between 1 and 10000)),
  drop constraint wp_votes_score_check,
  alter column score type numeric using score::numeric,
  add constraint wp_votes_score_check check (score between 0.1 and 10 and score = round(score, 1)),
  add column is_private boolean not null default false;

create or replace function public.wp_scores(media text)
returns table(season integer,episode integer,score numeric,votes bigint)
language sql stable security definer set search_path=''
as $$
 select v.season,v.episode,round(avg(v.score),2),count(*)
 from public.wp_votes v where v.title_id=media and not v.is_private
 group by v.season,v.episode order by v.season,v.episode
$$;

create or replace function public.wp_track_average() returns trigger
language plpgsql security definer set search_path='' as $$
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
    where title_id=media and season=0 and episode=0 and not is_private having count(*)>=5
    on conflict(title_id,day) do update set score=excluded.score,votes=excluded.votes;
  end if;
  return null;
end $$;

-- Keep ambiguous targets and superseded ratings available only to their owners.
-- Store no review text, contact data or credentials. No second vote in the averages.
create table public.wp_vote_archive (
  user_id uuid not null references auth.users(id) on delete cascade,
  media_type text not null check (media_type in ('tv','movie')),
  tmdb_tv_id integer not null check (tmdb_tv_id > 0),
  season_number integer not null check (season_number >= 0),
  episode_number integer not null check (episode_number >= 0),
  movie_id integer not null check (movie_id >= 0),
  rating numeric not null check (rating between 0.1 and 10 and rating = round(rating, 1)),
  updated_at timestamptz not null,
  reason text not null check (reason in ('unmapped','superseded','existing')),
  primary key(user_id,media_type,tmdb_tv_id,season_number,episode_number,movie_id)
);
alter table public.wp_vote_archive enable row level security;
revoke all on public.wp_vote_archive from public, anon, authenticated;
grant select, delete on public.wp_vote_archive to authenticated;
grant select, insert on public.wp_vote_archive, public.wp_votes to service_role;
create policy wp_own_vote_archive on public.wp_vote_archive for select to authenticated
  using ((select auth.uid())=user_id);
create policy wp_delete_own_vote_archive on public.wp_vote_archive for delete to authenticated
  using ((select auth.uid())=user_id);
notify pgrst, 'reload schema';
commit;
