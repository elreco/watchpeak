-- Run once as the database owner, in the same transaction as
-- SET LOCAL watchpeak.reels_origin = 'https://your-own-app.example';
-- This file is separate so self-hosters cannot accidentally call a shared service.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
do $setup$
declare
  origin text := current_setting('watchpeak.reels_origin');
begin
  if origin !~ '^https://[a-zA-Z0-9.-]+$' then raise exception 'Set an HTTPS origin'; end if;
  perform cron.schedule('watchpeak-reels','* * * * *',format($task$
    with ticket as (
      insert into public.wp_reel_wake(singleton)
      select true where
        exists (select from public.wp_reel_jobs where status='active' and next_at<=now() and (lock_until is null or lock_until<now()))
        or exists (select from public.wp_reel_accounts where refresh_at<=now())
        or exists (select from public.wp_reel_events where measure_at<=now())
      on conflict (singleton) do update set ticket=gen_random_uuid(), created_at=now()
        where public.wp_reel_wake.created_at < now() - interval '3 minutes'
      returning ticket
    )
    select net.http_post(url:=%L, body:=jsonb_build_object('ticket',ticket),timeout_milliseconds:=250000) from ticket;
    delete from cron.job_run_details where jobid=(select jobid from cron.job where jobname='watchpeak-reels')
      and start_time<now()-interval '2 days' and extract(minute from now())=0;
  $task$,origin||'/api/reels/dispatch'));
end $setup$;
