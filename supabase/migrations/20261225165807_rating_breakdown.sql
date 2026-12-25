begin;
-- Keep wp_scores(text) intact for existing installations and older clients.
-- Only this narrowly scoped aggregate reads across owners, outside the API schema.
create schema wp_analytics;
revoke all on schema wp_analytics from public, anon, authenticated;
grant usage on schema wp_analytics to anon, authenticated;

create function wp_analytics.public_scores(media text)
returns table(season integer, episode integer, score numeric, votes bigint, distribution bigint[])
language sql stable security definer set search_path = ''
as $$
  select v.season, v.episode, round(avg(v.score), 2), count(*),
    case when v.season = 0 and count(*) >= 5 then array[
      count(*) filter (where v.score < 2),
      count(*) filter (where v.score >= 2 and v.score < 3),
      count(*) filter (where v.score >= 3 and v.score < 4),
      count(*) filter (where v.score >= 4 and v.score < 5),
      count(*) filter (where v.score >= 5 and v.score < 6),
      count(*) filter (where v.score >= 6 and v.score < 7),
      count(*) filter (where v.score >= 7 and v.score < 8),
      count(*) filter (where v.score >= 8 and v.score < 9),
      count(*) filter (where v.score >= 9 and v.score < 10),
      count(*) filter (where v.score = 10)
    ] end
  from public.wp_votes v
  where v.title_id = media and not v.is_private
  group by v.season, v.episode order by v.season, v.episode
$$;
revoke all on function wp_analytics.public_scores(text) from public, anon, authenticated;
grant execute on function wp_analytics.public_scores(text) to anon, authenticated;

create function public.wp_score_details(media text)
returns table(season integer, episode integer, score numeric, votes bigint, distribution bigint[])
language sql stable security invoker set search_path = ''
as $$
  select * from wp_analytics.public_scores(media)
$$;
revoke all on function public.wp_score_details(text) from public, anon, authenticated;
grant execute on function public.wp_score_details(text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
