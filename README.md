[![Watch Peak — Example episode heatmap. Season 3, episode 7 stands out at 9.8 out of 10.](docs/assets/watch-peak.svg)](https://www.watchpeak.app/?lang=en)

# Watch Peak · TV episode ratings and heatmaps

Watch Peak is an open-source ratings aggregator for **TV shows, movies, video games and anime**. See where a season peaks, compare the audience scores on IMDb, TMDB and Trakt, or explore the Watch Peak community’s own ratings. Run it locally with Node.js, build with the **REST API** or connect an AI assistant to the **MCP server**.

<p align="center">
  <a href="https://www.watchpeak.app/?lang=en"><strong>Open Watch Peak ↗</strong></a>
  &nbsp; · &nbsp;
  <a href="https://www.watchpeak.app/title/series-tt0903747?lang=en">Try a heatmap</a>
  &nbsp; · &nbsp;
  <a href="https://www.watchpeak.app/install?lang=en">Install the web app</a>
  &nbsp; · &nbsp;
  <a href="https://www.watchpeak.app/api?lang=en">API &amp; MCP</a>
  &nbsp; · &nbsp;
  <a href="#run-locally">Run locally</a>
</p>

## Install Watch Peak

Open [Watch Peak](https://www.watchpeak.app/) in your browser. When installation is available, choose **Install Watch Peak** in the mobile menu or the page footer. On iPhone and iPad, open Safari and choose **Share → Add to Home Screen → Add**.

The installed app opens in its own window and follows the same releases as the website. Fresh ratings and the Studio require a connection. If you lose connectivity, the offline screen lets you retry the same page. The service worker never saves account pages, API responses or drafts.

Use the download button beside a title’s rating sources to save its public scores and episode grid. [Offline titles](https://www.watchpeak.app/offline?lang=en) are local to the device and may be cleared by your browser. Open a title online to update its copy.

## Explore the ratings

In the example above, each row is a season and each tile is an episode. **S3 E7** scores **9.8/10**. Switch to the line chart to see how the season built up to that peak, or open the list to find an episode by name.

| Open a title | Try this |
| --- | --- |
| [Breaking Bad](https://www.watchpeak.app/title/series-tt0903747?lang=en&season=5) | Find the strongest three-episode run in the final season. |
| [Interstellar](https://www.watchpeak.app/title/movie-tt0816692?lang=en) | Compare averages and rating counts across sources. |
| [Elden Ring](https://www.watchpeak.app/title/game-1245620?lang=en) | Check what percentage of Steam reviews are positive. |
| [Attack on Titan](https://www.watchpeak.app/title/anime-16498?lang=en&axes=seasons) | Follow the first season’s 25 episodes down a single column. |

[Compare up to five titles](https://www.watchpeak.app/compare?ids=series-tt0903747,series-tt0944947,series-tt3032476&lang=en). Start with Breaking Bad, Game of Thrones and Better Call Saul. Switch between sources or season averages, then copy a link to your comparison.

Open **Share** on a title page. The **Video**, **Portrait** and **Landscape** tabs combine the cover and banner, when available, with ratings and a labelled episode heatmap. The current season, source and axis selection carry over. Use the arrows to select a section of a long series. Add a headline, a handle and your choice of colour.

Your browser creates the personalized files locally. Export a silent 5, 7 or 10 second MP4 or WebM at 1080 × 1920 for TikTok, YouTube Shorts and Instagram Reels, or download a portrait (1080 × 1920) or landscape (1200 × 630) PNG. Use the share sheet on supported devices. Copied links and their public preview cards do not include your handle or headline.

[Open the sharing studio](https://www.watchpeak.app/studio?lang=en) to preview a Reel, pick a single title or rotate through the current top ten, and simulate a calendar in your time zone. Paid accounts can save drafts. Automatic posting and insights require a configured [Instagram Login integration](docs/instagram.md) and each member’s permission. The studio shows whether the installation is connected.

To see how your audience would rate a season, [start a poll](https://www.watchpeak.app/workspace?lang=en). Poll votes stay separate from the public score.

Each source gets equal weight in the overall score. Missing episodes stay blank. Steam positive review percentages are shown separately. [How ratings are calculated](https://www.watchpeak.app/methodology?lang=en)

[English](https://www.watchpeak.app/?lang=en) · [Français](https://www.watchpeak.app/) · [Español](https://www.watchpeak.app/?lang=es) · [Deutsch](https://www.watchpeak.app/?lang=de) · [Italiano](https://www.watchpeak.app/?lang=it) · [Português do Brasil](https://www.watchpeak.app/?lang=pt)

## REST API and MCP server

[Try the console](https://www.watchpeak.app/api?lang=en) or [download OpenAPI](https://www.watchpeak.app/openapi.json). Search and audience ratings work without a key. Look up a title, then request the first season across sources or filter it to IMDb.

```sh
curl -sS 'https://www.watchpeak.app/v1/titles?q=Breaking%20Bad'
curl -sS 'https://www.watchpeak.app/v1/audience/series-tt0903747?season=1'
curl -sS 'https://www.watchpeak.app/v1/audience/series-tt0903747?season=1&source=IMDb'
```

Connect an assistant to `https://www.watchpeak.app/mcp` over Streamable HTTP. Ask it to run `find_titles`, then `audience_ratings` with `season=1`. Each source includes its original rating, a normalized score and a count when published. Steam's percentage of positive reviews is reported separately. Studio adds comparison, community rating history and analysis of your own scores. [Preview the analysis locally in your browser](https://www.watchpeak.app/api?lang=en#analyze_ratings) or [read the API guide in French](docs/api.md).

## Run locally

Use **Node.js 24** and npm. You can explore the catalogue without a Supabase or Stripe account. With Supabase enabled, signing in imports local bookmarks once and keeps each member’s private watchlist in sync across devices.

```sh
git clone https://github.com/elreco/watchpeak.git
cd watchpeak
cp .env.example .env
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:8080). The sample catalogue includes episode numbers. Ratings and artwork load from available providers. Missing ratings stay blank. See the [provider setup guide in French](docs/connecteurs.md) for access requests, refresh schedules and checks with `npm run connectors`.

### Direct connectors

Watch Peak reads each platform’s own ratings. The repository includes the adapters for [films and TV](server/screen.ts), [episodes](server/episodes.ts), [games and anime](server/other.ts), and [IMDb files](server/imdb). The [setup guide](docs/connecteurs.md#fonctionnement-sans-clé) lists each direct connection, required credentials and refresh schedules.

Without provider keys, you can still search 53,365 films from the included offline catalogue. The French interface links directly to AlloCiné for 63,918 films and 7,845 series. These [CC0 identifiers and title records](NOTICE.md) contain no ratings. Instances authorised by AlloCiné can [enable direct title ratings](docs/connecteurs.md#allociné) or supply a licensed feed. This is disabled by default.

### IMDb ratings

For [personal, non-commercial use](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX), run `npm run imdb:local` after installing dependencies. Watch Peak downloads the [daily ratings and episode files](https://data.imdb.com/non-commercial-datasets/) directly from IMDb. No provider key or AWS account is needed. Open the [IMDb episode grid](http://127.0.0.1:8091/title/series-tt0903747?source=IMDb&lang=en) or [inspect the import](http://127.0.0.1:8091/api/health).

The personal server runs on loopback, keeps the index in SQLite and does not connect to Supabase. While running it checks for a new release every five minutes and every minute once the current publication is 22 hours old. An unchanged file requires only a conditional HEAD request. Its [lookup endpoints](docs/connecteurs.md#imdb-en-local) are local only.

[Watch Peak’s hosted episode grid](https://www.watchpeak.app/title/series-tt0903747?source=IMDb&lang=en) uses the latest verified release until its replacement passes validation. Hosted display is disabled by default and requires [separate rights and configuration](docs/connecteurs.md#imdb). The repository and Docker image contain no IMDb files. The personal dataset is excluded from audience responses. On hosted instances, set `AUDIENCE_SOURCES` to the comma-separated list of providers you can include in REST and MCP. Without this setting, the audience tools use all active providers.

<details>
<summary><strong>Set up accounts, voting and deployment</strong></summary>

1. Apply the [Supabase migrations](supabase/migrations) in filename order. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `PUBLIC_URL` in `.env`.
2. Allow `/auth/callback` on your public origin in Supabase Auth. Keep server secrets out of Git and the `public/` directory.
3. For Fly.io, copy [fly.example.toml](fly.example.toml) to `fly.toml` and set your app name and public URL. For other hosts, use the [Dockerfile](Dockerfile).

Use only providers you’re authorised to access. To refresh local catalogue data, run `npm run refresh` and `npm run editorial`, then restart the server. The generated `server/*.local.json` files stay out of version control.

Stripe is optional. Payments are off by default. See the [self-hosting guide in French](docs/hosting.md) for authentication, deployment and billing.

</details>

## Community data

[Explore member profiles](https://www.watchpeak.app/community?lang=en) or [choose which ratings to share](https://www.watchpeak.app/profile?lang=en). Each title and episode has its own discussion with replies, spoiler controls and reactions. See the [community guide](docs/community.md) for visibility, moderation and optional review imports.

Use [community_ratings](https://www.watchpeak.app/api?lang=en#community_ratings) for Watch Peak members’ scores and counts. This endpoint remains available for existing clients.

```sh
curl -fsS 'https://www.watchpeak.app/v1/ratings/series-tt0903747'
```

## Contribute

Read the [contribution guide](CONTRIBUTING.md) or [report a security issue privately](SECURITY.md). You can test changes and preview the production build locally. Stop the development server first to free port 8080.

```sh
npm test
npm run build
npm start
```

[AGPL-3.0-only](LICENSE) · [Brand, data and third-party notices](NOTICE.md)
