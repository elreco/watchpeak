begin;
set local lock_timeout = '4s';

-- No API table grants. Only the small JSON projections below cross the schema boundary.
create schema wp_social;
revoke all on schema wp_social from public, anon, authenticated;
grant usage on schema wp_social to anon, authenticated, service_role;
create table wp_social.members (
  user_id uuid primary key references auth.users on delete cascade,
  handle text not null check (handle ~ '^[A-Za-z0-9_]{1,24}$'),
  bio text not null default '' check (char_length(bio)<=180),
  tint int not null default 0 check (tint between 0 and 5),
  listed boolean not null default false,
  sharing text not null default 'none' check (sharing in ('none','reviews','all')),
  created_at timestamptz not null default now()
);
create unique index members_handle on wp_social.members(lower(handle));
create table wp_social.comments (
  id uuid primary key default gen_random_uuid(),
  author uuid references wp_social.members on delete set null,
  title_id text not null check (title_id ~ '^((series|movie)-tt[0-9]{7,10}|(tv|game|anime)-[1-9][0-9]{0,8})$'),
  season int not null default 0,
  episode int not null default 0,
  check ((season=0 and episode=0) or (title_id ~ '^(series|tv|anime)-' and season between 1 and 9999 and episode between 1 and 10000)),
  parent uuid references wp_social.comments,
  depth int not null default 0 check (depth between 0 and 8),
  body text check (body is null or (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]')),
  spoiler boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  hidden boolean not null default false,
  moderated boolean not null default false,
  source_id uuid unique,
  original_score numeric,
  constraint valid_reply check ((parent is null)=(depth=0))
);
create index comment_feed on wp_social.comments(created_at desc,id) where body is not null and not hidden and not moderated;
create index comment_title on wp_social.comments(title_id,season,episode,created_at desc) where parent is null;
create index comment_replies on wp_social.comments(parent,created_at,id);
create index comment_profile on wp_social.comments(author,created_at desc);
create index comment_score on wp_social.comments(author,title_id,season,episode) where original_score is not null;
create table wp_social.reactions (
  target uuid references wp_social.comments on delete cascade,
  actor uuid references auth.users on delete cascade,
  kind text not null check (kind in ('like','love','laugh','wow','sad','dislike')),
  primary key (target,actor)
);
create index reaction_actor on wp_social.reactions(actor);
create table wp_social.reports (
  target uuid references wp_social.comments on delete cascade,
  actor uuid references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (target,actor)
);
create index report_actor on wp_social.reports(actor);
alter table wp_social.members enable row level security;
alter table wp_social.comments enable row level security;
alter table wp_social.reactions enable row level security;
alter table wp_social.reports enable row level security;
revoke all on all tables in schema wp_social from public, anon, authenticated;

-- Keep the thread structure when an account is removed. Retain the import key only for deduplication.
create function wp_social.clear_comment() returns trigger language plpgsql set search_path='' as $$
begin
  if new.author is null or new.body is null then
    new.body:=null; new.original_score:=null; new.spoiler:=false; new.author:=null;
    delete from wp_social.reactions where target=new.id;
  end if;
  return new;
end $$;
create trigger clear_comment before update of author,body on wp_social.comments
for each row execute function wp_social.clear_comment();

create view wp_social.published with (security_invoker=true) as
  select c.*,m.handle,m.tint from wp_social.comments c join wp_social.members m on m.user_id=c.author
  where c.body is not null and not c.hidden and not c.moderated and m.listed;

-- Historic accounts only share scores originally attached to a public review.
-- The live vote must still match. No former score is reconstructed after a deletion.
create view wp_social.ratings with (security_invoker=true) as
  select v.* from public.wp_votes v join wp_social.members m on m.user_id=v.user_id
  where m.listed and not v.is_private and (m.sharing='all' or (m.sharing='reviews' and exists (
    select from wp_social.published c where c.author=v.user_id and c.title_id=v.title_id
      and c.season=v.season and c.episode=v.episode and c.original_score=v.score
  )));
revoke all on all tables in schema wp_social from public,anon,authenticated;

create function wp_social.member_card(m wp_social.members) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('handle',m.handle,'bio',m.bio,'tint',m.tint,
   'mine',coalesce(m.user_id=auth.uid(),false),'listed',m.listed,'sharing',m.sharing,
   'comments',(select count(*) from wp_social.published where author=m.user_id),
   'votes',count(*),'average',round(avg(v.score),1),'titles',count(*) filter(where season=0),
   'distribution',coalesce((select jsonb_object_agg(n,amount) from (
      select ceil(score)::int n,count(*) amount from wp_social.ratings where user_id=m.user_id group by 1
   ) buckets),'{}'::jsonb))
 from wp_social.ratings v where v.user_id=m.user_id
$$;

create function wp_social.counts(cid uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('reactions',coalesce(jsonb_object_agg(kind,n),'{}'::jsonb),'reaction',max(kind) filter (where mine))
 from (select kind,count(*) n,bool_or(actor=auth.uid()) mine from wp_social.reactions where target=cid group by kind) r
$$;

create function wp_social.message(cid uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'depth',c.depth,'parent',c.parent,'title',c.title_id,
   'season',c.season,'episode',c.episode,'created',c.created_at,
   'replies',(select count(*) from wp_social.comments ch where ch.parent=c.id
      and (exists(select from wp_social.published p where p.id=ch.id) or exists(select from wp_social.comments g where g.parent=ch.id))))
   || case when p.id is null then jsonb_build_object('deleted',true)
     else jsonb_build_object('body',p.body,'spoiler',p.spoiler,'edited',p.edited_at,'handle',p.handle,
      'tint',p.tint,'mine',coalesce(p.author=auth.uid(),false),
      'reported',exists(select from wp_social.reports where target=c.id and actor=auth.uid()),
      'score',(select score from wp_social.ratings where user_id=p.author and title_id=p.title_id and season=p.season and episode=p.episode))
       || wp_social.counts(c.id) end
 from wp_social.comments c left join wp_social.published p on p.id=c.id where c.id=cid
$$;

create function wp_social.read_page(op text, args jsonb) returns jsonb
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
  if op='members' then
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
    return jsonb_build_object('items',items,'handle',(select handle from wp_social.members where user_id=me and listed),
      'tint',(select tint from wp_social.members where user_id=me and listed),
      'total',(select count(*) from wp_social.published where title_id=media and (s is null or (season=s and episode=e))));
  end if;
  raise exception 'unknown operation';
end $$;

create function wp_social.change(op text,args jsonb) returns jsonb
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
    insert into wp_social.members(user_id,handle,bio,tint,listed,sharing)
      values(me,nick,btrim(args->>'bio'),(args->>'tint')::int,(args->>'listed')::boolean,args->>'sharing')
      on conflict (user_id) do update set handle=excluded.handle,bio=excluded.bio,tint=excluded.tint,listed=excluded.listed,sharing=excluded.sharing;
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

create function public.wp_community_page(op text,args jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$select wp_social.read_page(op,args)$$;
create function public.wp_community_change(op text,args jsonb) returns jsonb
language sql security invoker set search_path='' as $$select wp_social.change(op,args)$$;

-- Server-only, atomic import. Never overwrite an edited comment or resurrect a deleted reaction.
create function wp_social.restore(batch jsonb, apply boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  missing int;
  imported int:=0;
  reacted int:=0;
  row_data jsonb;
  new_id uuid;
begin
  if jsonb_typeof(batch)<>'array' or jsonb_array_length(batch)>400 then raise exception 'invalid batch'; end if;
  if exists(select from jsonb_array_elements(batch) b left join auth.users u on u.id=(b->>'author')::uuid where u.id is null)
    or exists(select from jsonb_array_elements(batch) b cross join lateral jsonb_array_elements(b->'reactions') v
      left join auth.users u on u.id=(v->>'actor')::uuid where u.id is null) then raise exception 'unknown account'; end if;
  if exists(select from jsonb_array_elements(batch) b join wp_social.comments c on c.source_id=(b->>'source')::uuid
    where c.author is not null and (c.author,c.title_id,c.season,c.episode) is distinct from
      ((b->>'author')::uuid,b->>'title',(b->>'season')::int,(b->>'episode')::int)) then raise exception 'conflicting source'; end if;
  select count(*) into missing from jsonb_array_elements(batch) b
    where not exists(select from wp_social.comments where source_id=(b->>'source')::uuid);
  if apply and missing>0 then
    insert into wp_social.members(user_id,handle,tint,listed,sharing)
    select distinct on (a) a, b->>'handle',(b->>'tint')::int,listed,case when listed then 'reviews' else 'none' end
      from (select b,(b->>'author')::uuid a,not (b->>'hidden')::boolean listed from jsonb_array_elements(batch) b) rows
      order by a,listed desc on conflict(user_id) do nothing;
    for row_data in select * from jsonb_array_elements(batch) loop
      insert into wp_social.comments(source_id,author,title_id,season,episode,body,spoiler,hidden,created_at,edited_at,original_score)
      values ((row_data->>'source')::uuid,(row_data->>'author')::uuid,row_data->>'title',
        (row_data->>'season')::int,(row_data->>'episode')::int,row_data->>'body',(row_data->>'spoiler')::boolean,
        (row_data->>'hidden')::boolean,(row_data->>'created')::timestamptz,(row_data->>'edited')::timestamptz,(row_data->>'score')::numeric)
      on conflict (source_id) do nothing returning id into new_id;
      if found then
        imported:=imported+1;
        insert into wp_social.reactions(target,actor,kind)
        select new_id,(r->>'actor')::uuid,r->>'kind' from jsonb_array_elements(row_data->'reactions') r;
        reacted:=reacted+jsonb_array_length(row_data->'reactions');
      end if;
    end loop;
  end if;
  return jsonb_build_object('pending',missing-imported,'imported',imported,'reactions',reacted);
end $$;
create function public.wp_restore_comments(batch jsonb,apply boolean) returns jsonb
language sql security invoker set search_path='' as $$select wp_social.restore(batch,apply)$$;

revoke all on all functions in schema wp_social from public,anon,authenticated,service_role;
revoke all on function public.wp_community_page,public.wp_community_change,public.wp_restore_comments from public,anon,authenticated,service_role;
grant execute on function wp_social.read_page,public.wp_community_page to anon,authenticated;
grant execute on function wp_social.change,public.wp_community_change to authenticated;
grant execute on function wp_social.restore,public.wp_restore_comments to service_role;
notify pgrst,'reload schema';
commit;
