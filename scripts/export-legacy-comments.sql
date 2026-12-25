-- Read only. Run on the old Watch Peak project and write JSON outside the repository.
with reviews as (
  select id, user_id, tmdb_tv_id, media_type,
         0 season_number, 0 episode_number, 0 movie_id,
         rating, comment, contains_spoilers, created_at, updated_at, activity_visibility
    from title_reviews
  union all
  select id, user_id, tmdb_tv_id, media_type, season_number, episode_number, movie_id,
         rating, comment, contains_spoilers, created_at, updated_at, activity_visibility
    from episode_reviews
), reactions as (
  select review_id, user_id, is_helpful from title_review_helpfulness_votes
  union all
  select review_id, user_id, is_helpful from episode_review_helpfulness_votes
)
select r.*, p.is_private, case when p.is_private is false then p.username end username,
       coalesce((
         select json_agg(json_build_object('user_id', h.user_id, 'helpful', h.is_helpful) order by h.user_id)
           from reactions h
           join profiles ph on ph.id = h.user_id
          where h.review_id = r.id and ph.is_private is false
       ), '[]') reactions
  from reviews r
  join profiles p on p.id = r.user_id
 where btrim(r.comment) <> ''
 order by r.id;
