begin;
create table public.wp_saved_titles (
  user_id uuid not null references auth.users(id) on delete cascade,
  title_id text not null check (title_id ~ '^((series|movie)-tt[0-9]{7,10}|(tv|game|anime)-[1-9][0-9]{0,8})$'),
  name text not null check (char_length(btrim(name)) between 1 and 300),
  year text not null default '' check (char_length(year) <= 24),
  poster text check (char_length(poster) <= 800 and poster ~ '^https://[a-zA-Z0-9.-]+/'),
  saved_at timestamptz not null default clock_timestamp(),
  primary key(user_id,title_id)
);
alter table public.wp_saved_titles enable row level security;
revoke all on public.wp_saved_titles from public, anon, authenticated;
grant select, delete, insert(user_id,title_id,name,year,poster) on public.wp_saved_titles to authenticated;
create policy wp_own_list on public.wp_saved_titles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Only send explicit edits. A device with stale state cannot replace the whole list.
-- One transaction per batch. A matching revision avoids returning unchanged poster data.
create function public.wp_sync_list(owner_id uuid, changes jsonb default '[]', known text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare revision text; items jsonb;
begin
  if auth.uid() is null or owner_id is distinct from auth.uid() then
    raise exception 'Wrong account' using errcode = '42501';
  end if;
  if changes is null or jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 100 then
    raise exception 'Invalid batch';
  end if;
  if jsonb_array_length(changes) > 0 then
    delete from public.wp_saved_titles s
      using jsonb_array_elements(changes) c
      where s.user_id = owner_id and s.title_id = c->>'id' and c->'remove' = 'true'::jsonb;
    insert into public.wp_saved_titles(user_id,title_id,name,year,poster)
      select owner_id, c->>'id', c->>'name', coalesce(c->>'year',''), c->>'poster'
      from jsonb_array_elements(changes) with ordinality as x(c,pos)
      where c->'remove' is distinct from 'true'::jsonb order by pos
      on conflict (user_id,title_id) do nothing;
  end if;
  -- Use the same snapshot for the revision and the response.
  select md5(coalesce(string_agg(s.title_id || ':' || extract(epoch from s.saved_at), ',' order by s.title_id),'')),
    coalesce(jsonb_agg(jsonb_build_object('id',s.title_id,'name',s.name,'year',s.year,'poster',s.poster)
      order by s.saved_at desc, s.title_id),'[]'::jsonb)
    into revision,items from public.wp_saved_titles s where s.user_id = owner_id;
  return jsonb_build_object('revision',revision,'items',case when known = revision then null else items end);
end $$;
revoke all on function public.wp_sync_list(uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.wp_sync_list(uuid,jsonb,text) to authenticated;
commit;
