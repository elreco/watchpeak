begin;
set local lock_timeout = '4s';

-- Only a preset key is stored. Artwork ships with the client. Existing accounts keep their initial.
alter table wp_social.members add column avatar text not null default 'initial'
  check (avatar in ('initial','orbit','fox','cat','robot','ghost','frog','popcorn','rabbit','owl','alien','panda'));

create or replace view wp_social.published with (security_invoker=true) as
  select c.*,m.handle,m.tint,m.avatar from wp_social.comments c join wp_social.members m on m.user_id=c.author
  where c.body is not null and not c.hidden and not c.moderated and m.listed;

create or replace function wp_social.member_card(m wp_social.members) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('handle',m.handle,'bio',m.bio,'tint',m.tint,'avatar',m.avatar,
   'mine',coalesce(m.user_id=auth.uid(),false),'listed',m.listed,'sharing',m.sharing,
   'comments',(select count(*) from wp_social.published where author=m.user_id),
   'votes',count(*),'average',round(avg(v.score),1),'titles',count(*) filter(where season=0),
   'distribution',coalesce((select jsonb_object_agg(n,amount) from (
      select ceil(score)::int n,count(*) amount from wp_social.ratings where user_id=m.user_id group by 1
   ) buckets),'{}'::jsonb))
 from wp_social.ratings v where v.user_id=m.user_id
$$;

create or replace function wp_social.message(cid uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'depth',c.depth,'parent',c.parent,'title',c.title_id,
   'season',c.season,'episode',c.episode,'created',c.created_at,
   'replies',(select count(*) from wp_social.comments ch where ch.parent=c.id
      and (exists(select from wp_social.published p where p.id=ch.id) or exists(select from wp_social.comments g where g.parent=ch.id))))
   || case when p.id is null then jsonb_build_object('deleted',true)
     else jsonb_build_object('body',p.body,'spoiler',p.spoiler,'edited',p.edited_at,'handle',p.handle,
      'tint',p.tint,'avatar',p.avatar,'mine',coalesce(p.author=auth.uid(),false),
      'reported',exists(select from wp_social.reports where target=c.id and actor=auth.uid()),
      'score',(select score from wp_social.ratings where user_id=p.author and title_id=p.title_id and season=p.season and episode=p.episode))
       || wp_social.counts(c.id) end
 from wp_social.comments c left join wp_social.published p on p.id=c.id where c.id=cid
$$;

create or replace function wp_social.read_page(op text, args jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  skip_n int:=greatest(0,least(100000,coalesce((args->>'skip')::int,0)));
  needle text:=lower(left(btrim(args->>'q'),24));
  m wp_social.members;
  result jsonb;
  items jsonb;
  media text:=args->>'title';
  s int:=(args->>'season')::int;
  e int:=(args->>'episode')::int;
  pid uuid:=(args->>'parent')::uuid;
  focus_id uuid:=(args->>'focus')::uuid;
begin
  if op='identity' then
    -- Header only, no list of ratings, no public lookup by handle.
    return (select jsonb_build_object('initial',left(handle,1),'tint',tint,'avatar',avatar)
            from wp_social.members where user_id=me);
  elsif op='members' then
    select coalesce(jsonb_agg(wp_social.member_card(t.member)),'[]'::jsonb) into items from (
      select u as member from wp_social.members u where u.listed and strpos(lower(u.handle),coalesce(needle,''))>0
      order by lower(u.handle)=needle desc, strpos(lower(u.handle),coalesce(needle,''))=1 desc,
        (select max(c.created_at) from wp_social.published c where c.author=u.user_id) desc nulls last,
        lower(u.handle) limit 13 offset skip_n
    ) t;
    return jsonb_build_object('items',items);
  elsif op='recent' then
    select coalesce(jsonb_agg(wp_social.message(t.id)),'[]'::jsonb) into items from (
      select id from wp_social.published order by created_at desc,id limit 9 offset skip_n
    ) t;
    return jsonb_build_object('items',items);
  elsif op='profile' then
    if args->>'handle' is null then
      select * into m from wp_social.members where user_id=me;
    else
      select * into m from wp_social.members where lower(handle)=lower(args->>'handle') and listed;
    end if;
    if m.user_id is null then return jsonb_build_object('profile',null,'items','[]'::jsonb); end if;
    result:=wp_social.member_card(m);
    if args->>'section'='comments' then
      select coalesce(jsonb_agg(wp_social.message(t.id)),'[]'::jsonb) into items from (
        select id from wp_social.published where author=m.user_id order by created_at desc,id limit 13 offset skip_n
      ) t;
    elsif args->>'section'='private' then
      if me is distinct from m.user_id then return jsonb_build_object('profile',result,'items','[]'::jsonb); end if;
      select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into items from (
        select id,title_id as title,season,episode,body,created_at as created,spoiler,true as mine,true as hidden
        from wp_social.comments where author=me and body is not null and (hidden or not m.listed) and not moderated
        order by created_at desc,id limit 13 offset skip_n
      ) t;
    else
      select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into items from (
        select title_id as title,season,episode,score from wp_social.ratings where user_id=m.user_id and
        case args->>'section' when 'episodes' then season>0 when 'titles' then season=0 else true end
        order by score desc,title_id,season,episode limit 13 offset skip_n
      ) t;
    end if;
    return jsonb_build_object('profile',result,'items',items);
  elsif op='thread' then
    if pid is not null and not exists(select from wp_social.comments where id=pid and title_id=media
       and (s is null or (season=s and episode=e)) and not hidden) then raise exception 'missing'; end if;
    select coalesce(jsonb_agg(wp_social.message(t.id)),'[]'::jsonb) into items from (
      select c.id from wp_social.comments c
      where c.title_id=media and (s is null or (c.season=s and c.episode=e))
        and (case when focus_id is not null then c.id=focus_id
               when pid is not null then c.parent=pid else c.parent is null end)
        and not c.hidden
        and (exists(select from wp_social.published p where p.id=c.id)
          or exists(select from wp_social.comments ch where ch.parent=c.id))
      order by case when pid is not null then c.created_at end,
        case when args->>'sort'='popular' and pid is null then (select count(*) from wp_social.reactions where target=c.id) end desc,
        c.created_at desc,c.id limit 9 offset skip_n
    ) t;
    select * into m from wp_social.members where user_id=me and listed;
    return jsonb_build_object('items',items,'handle',m.handle,'tint',m.tint,'avatar',m.avatar,
      'total',(select count(*) from wp_social.published where title_id=media and (s is null or (season=s and episode=e))));
  end if;
  raise exception 'unknown operation';
end $$;

create or replace function wp_social.change(op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  me uuid:=auth.uid();
  cid uuid:=(args->>'id')::uuid;
  media text:=args->>'title';
  pid uuid:=(args->>'parent')::uuid;
  c wp_social.comments;
  s int:=coalesce((args->>'season')::int,0);
  e int:=coalesce((args->>'episode')::int,0);
  d int:=0;
  content text:=btrim(args->>'body');
  reaction text:=args->>'kind';
  nick text:=btrim(args->>'handle');
begin
  if me is null then raise exception 'auth required'; end if;
  if op='save' then
    if nick is null or nick !~ '^[A-Za-z0-9_]{3,24}$' then
      if not exists(select from wp_social.members where user_id=me and handle=nick) then raise exception 'invalid handle'; end if;
    end if;
    insert into wp_social.members as member(user_id,handle,bio,tint,listed,sharing,avatar)
      values(me,nick,btrim(args->>'bio'),(args->>'tint')::int,(args->>'listed')::boolean,args->>'sharing',
        case when args ? 'avatar' then args->>'avatar' else 'initial' end)
      on conflict (user_id) do update set
        handle=excluded.handle,bio=excluded.bio,tint=excluded.tint,listed=excluded.listed,sharing=excluded.sharing,
        -- A profile edit from an older client must not reset the member's choice.
        avatar=case when args ? 'avatar' then excluded.avatar else member.avatar end;
    return jsonb_build_object('handle',nick);
  elsif op='post' then
    perform pg_advisory_xact_lock(hashtextextended(me::text,81));
    if not exists(select from wp_social.members where user_id=me and listed) then raise exception 'profile required'; end if;
    if content is null then raise exception 'missing body'; end if;
    if (select count(*) from wp_social.comments where author=me and created_at>now()-interval '1 minute')>=8 then
      raise exception 'rate limit';
    end if;
    if pid is not null then
      select * into c from wp_social.comments where id=pid for update;
      if c.id is null or (c.title_id,c.season,c.episode) is distinct from (media,s,e) or c.depth>=8 or
         not exists(select from wp_social.published where id=pid) then raise exception 'invalid parent'; end if;
      d:=c.depth+1;
    end if;
    insert into wp_social.comments(author,title_id,season,episode,parent,depth,body,spoiler)
      values (me,media,s,e,pid,d,content,coalesce((args->>'spoiler')::boolean,false)) returning id into cid;
    return wp_social.message(cid);
  elsif op='edit' or op='delete' then
    if op='edit' and content is null then raise exception 'missing body'; end if;
    update wp_social.comments set body=case when op='edit' then content end,edited_at=now(),
      spoiler=coalesce((args->>'spoiler')::boolean,false)
    where id=cid and author=me and body is not null and not moderated;
    if not found then raise exception 'missing'; end if;
    return wp_social.message(cid);
  elsif op='react' or op='report' then
    perform from wp_social.comments where id=cid for update;
    if not exists(select from wp_social.published where id=cid) then raise exception 'missing'; end if;
    if op='report' then
      insert into wp_social.reports(target,actor) values (cid,me) on conflict do nothing;
      return jsonb_build_object('reported',true);
    end if;
    if reaction is null then
      delete from wp_social.reactions where target=cid and actor=me;
    else
      insert into wp_social.reactions(target,actor,kind) values (cid,me,reaction)
      on conflict (target,actor) do update set kind=excluded.kind;
    end if;
    return wp_social.counts(cid);
  end if;
  raise exception 'unknown operation';
end $$;

-- CREATE OR REPLACE retains the original grants and the private schema boundary.
notify pgrst,'reload schema';
commit;
