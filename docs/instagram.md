# Instagram Reels studio

Open [the studio](https://www.watchpeak.app/studio?lang=en) or use **Share → Schedule in the studio** on a title. The latter carries over the source, season, grid orientation, page and design. Visitors can preview and download a video in their browser. A paid Plus, Creator or Studio subscription enables private drafts. Automatic posting additionally requires an operator-configured integration, an Instagram professional account and explicit confirmation of a schedule.

## Prepare a post

1. Choose a film, series, game or anime, or choose **Trending**. A chart specifies where to find titles. A rating source determines which scores appear. A fixed rank uses the current title at that rank each time. Rotation picks the next title in the current top ten after the last successful post. If it has dropped out, rotation starts at the top again.
2. Choose the grid, colours, language and duration. Add a headline, a signature and a caption. The caption and headline accept `{title}`, `{score}`, `{source}`, `{rank}`, `{best}` and `{url}`. Rank requires a chart and best requires an episode. Unknown data can prevent publication. The displayed caption previews the current selection. Automatic video export uses the first grid page for trends.
3. Pick one date or a weekly pattern with up to three distinct times per selected day. Set the time zone, start date and optional inclusive end date. A missing hour at the spring clock change is skipped. A repeated hour runs once at its first occurrence. The combined agenda displays times in the browser’s local zone.
4. Save a draft or connect Instagram and review the destination account and times before confirming. The schedule starts with the next future slot. **Schedules** lets you edit, duplicate, pause, reopen or remove it. Editing an active schedule takes effect when saved. Returning it to draft stops future sends. A publication already handed to Instagram can still complete.
5. **Performance** shows the last 60 attempts. Insights are requested around 1 hour, 24 hours and 7 days after each post when allowed. Missing values are shown as dashes. Summed reach counts the same viewer again on different Reels. A member can refresh an individual post.

## Music for downloads and scheduled Reels

Choose **Match the genre** to rotate through tracks whose mood tags suit the film or series. A title with no matching genre uses the daily rotation. You can also choose the daily rotation directly, search **Music library** by title or tag, filter by mood, listen to a track, or turn the music off. Rotation follows the date in the schedule's time zone. Existing schedules without a music setting stay silent.

The Studio embeds the music in the video and credits the artist in the Instagram caption. When uploading a downloaded file yourself, include the full attribution shown in the preview. The [track list and recording sources](../public/music/CREDITS.md) document the excerpts from Scott Buckley's CC BY 4.0 catalogue. Run `node scripts/sync-reel-music.mjs` with FFmpeg on PATH to import newly licensed tracks before a deployment. Check the report for any source or audio failure before updating. MP3s are loaded on demand, so browsing the catalogue does not download the entire library.

The compact portrait video uses an episode average for the whole selection and a labelled excerpt when a large heatmap needs more than one page. Scheduled trends show the first excerpt. A fixed title can use any available page.

## Enable the integration on your own host

1. Deploy a single application instance at a public HTTPS origin. Set `PUBLIC_URL` to that exact origin. The production Docker image includes FFmpeg. For a local installation provide FFmpeg with libx264 and AAC on PATH or set `FFMPEG_PATH`. The process needs a writable temporary directory. Meta fetches a short-lived URL on the same instance that rendered the video. Multiple instances require shared temporary storage or guaranteed request affinity.
2. Configure Supabase Auth and the server's Supabase secret as described in [hosting](hosting.md). Apply the commerce migration before [the private Reels migration](../supabase/migrations/20261226013000_instagram_reels.sql). Run [the cron setup](../supabase/reels-cron.sql) as project owner with `pg_cron` and `pg_net`. For example, with psql from the repository root, replace the example origin and run the following in one session.

```sql
begin;
set local watchpeak.reels_origin = 'https://your-own-app.example';
\i supabase/reels-cron.sql
commit;
```

3. Configure [Instagram API with Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) on your Meta app. Use the Instagram app ID and secret for this integration. The redirect URI must exactly match `PUBLIC_URL` followed by `/api/reels/callback`. For Watch Peak this is `https://www.watchpeak.app/api/reels/callback`. Register the required privacy and data deletion information with Meta and add your professional test account. Request `instagram_business_basic`, `instagram_business_content_publish` and `instagram_business_manage_insights`. Complete Meta review and obtain the appropriate advanced access before opening this to professional accounts outside your app roles.
4. Store `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` and a stable, independent `REELS_ENCRYPTION_KEY` in your server secret manager. The last is 32 cryptographically random bytes encoded in base64. Generate it once, back it up securely and never expose it to Vite. Replacing it without migrating stored tokens requires members to reconnect. The supported API version defaults to `v27.0` and can be overridden with `INSTAGRAM_API_VERSION`.
5. Check `GET /api/reels/status`. The enabled flag indicates that server credentials are present. Validate the OAuth redirect with a managed professional test account before accepting customer schedules. A saved draft never publishes. Use an explicitly approved one-time post to verify [publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) and [insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights). Only post media you are allowed to distribute.

## Temporary review access

The host can set the server-only secret `REELS_REVIEW_ACCESS` to a single verified Supabase user UUID, a colon and the fixed grant start in Unix milliseconds. The grant expires exactly seven days after that instant, including across restarts. Clearing the secret revokes access early. It allows private draft preparation and Instagram Login. It never writes to the billing tables or grants publishing, insights or other plan benefits. Disconnect the test account in the Studio when finished.

An independent reviewer account can use `REELS_META_REVIEW` with its user UUID, a fixed start time in Unix milliseconds and a unique receipt UUID separated by colons. This seat expires after 365 days. The reviewer can connect their own professional test account, publish once and inspect the resulting metrics. The operator's separate `REELS_TEST_POST` grant binds a single approved test to a specific destination and receipt. Preserve receipt IDs across deployments to prevent a repeat post. Neither seat enables automatic schedules.

The operator can separately enable a trial on a pre-approved draft with the server-only `REELS_PILOT` value (existing schedule UUID, colon, ISO start date). The operator grant, destination and token must cover all three 18:00 Paris slots. The trial is limited to English seven-second top-ten rotations with genre-matched music and the approved caption. Only an operator with backend access can activate the existing draft. Pause or return it to draft in the Studio to stop it. Removing the pilot secret revokes this additional authorization. Billing and the external reviewer seat remain unchanged.

## Operations

The database checks indexed deadlines once per minute. Inactive installations make no outgoing cron requests. If work exists, a single-use ticket wakes the server. It takes a lease, records a unique receipt per schedule and due time, then resolves the current title, audience ratings and artwork. A missing source or a slot more than 20 minutes late is skipped. Sources retain their individual refresh cadences. Allow time for encoding and for Instagram processing after each scheduled time.

The worker processes one video at a time. A large IMDb import and an automatic Reel run in separate time slots on the same small host. On a fresh deployment, jobs using IMDb can wait up to three minutes for the first import before the usual source checks. The worker renders a 1080 × 1920 H.264 MP4 with AAC audio at 30 fps. When music is selected, it checks the source file against the expected digest and verifies the duration and audio level of the finished video before sending it to Instagram. A failed check blocks that post.

A random HTTPS address serves the file only during the Instagram container operation. The server removes the temporary file afterward. Supabase stores no video. Immediately before publication the database checks the subscription, account, schedule revision, lease and receipt. An ambiguous response stops this schedule. Inspect the Instagram account before resuming so that a post is never blindly retried.

Tokens are encrypted with AES-256-GCM and bound to the member and Instagram account. Disconnecting removes the local token, pauses active schedules and stops further metrics refreshes. Members can also revoke access in Instagram. Removing a schedule preserves past receipts. Deleting the Watch Peak account cascades to its connection, schedules and receipts. Published media stays on Instagram.

The weekly plan, publication history and insights are private. Database access is restricted to the backend. The scheduler cleans its own run logs after two days. Inspect the most recent executions without logging credentials or video URLs.

```sql
select d.start_time, d.end_time, d.status
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname='watchpeak-reels'
order by d.start_time desc limit 10;
```

Run `npm test` for the offline time-zone, access, API and simulated Meta tests. No tests publish a real post.
