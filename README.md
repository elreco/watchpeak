[![Watch Peak — Example episode heatmap. Season 3, episode 7 stands out at 9.8 out of 10.](docs/assets/watch-peak.svg)](https://www.watchpeak.app/title/series-tt0903747)

# Watch Peak · TV episode ratings and heatmaps

**Which three episodes would you watch back to back?** Open a show and scan the whole series in one grid. Each row is a season. Each square is an episode. Switch between IMDb, TMDB, Trakt and TVmaze to see where their audiences disagree.

<p align="center">
  <a href="https://www.watchpeak.app/title/series-tt0903747"><strong>Try the Breaking Bad heatmap ↗</strong></a>
  &nbsp; · &nbsp;
  <a href="https://www.watchpeak.app/demo.mp4">▶ Watch the 16-second demo</a>
  &nbsp; · &nbsp;
  <a href="#run-locally">Run locally</a>
  &nbsp; · &nbsp;
  <a href="https://www.watchpeak.app/install">Install the web app</a>
  &nbsp; · &nbsp;
  <a href="#rest-api-and-mcp-server">API &amp; MCP</a>
</p>

**Free to explore.** [Find a show](https://www.watchpeak.app) and open its episode grid without an account. Follow a season as a line chart, save it offline or share a link to the exact view you’re looking at.

**Open source.** The [AGPL-3.0-only code](LICENSE) runs locally with Node.js 24 and npm. You can explore the catalogue without a subscription, Supabase or Stripe. [Data and artwork](NOTICE.md) have separate terms. The hosted site also offers [optional plans](https://www.watchpeak.app/pricing).

## Explore the ratings

**Which shows ended on a high?** [Compare the last ten episodes of 18 TV dramas](https://www.watchpeak.app/charts/last-ten.html) or [download the 180 ratings](public/charts/last-ten.csv). The [chart](public/charts/last-ten.png) and adapted [TVmaze](https://www.tvmaze.com/api) data are available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

| Open a title | Try this |
| --- | --- |
| [Game of Thrones](https://www.watchpeak.app/title/series-tt0944947) | Find the two highest-rated episodes. Does the answer change when you select a single source? |
| [Breaking Bad](https://www.watchpeak.app/title/series-tt0903747?season=5) | Find the strongest three-episode run in the final season. |
| [Interstellar](https://www.watchpeak.app/title/movie-tt0816692) | Compare averages and rating counts across sources. |
| [Elden Ring](https://www.watchpeak.app/title/game-1245620) | Check what percentage of Steam reviews are positive. |
| [Attack on Titan](https://www.watchpeak.app/title/anime-16498?axes=seasons) | Follow the first season’s 25 episodes down a single column. |

[Compare up to five titles](https://www.watchpeak.app/compare?ids=series-tt0903747,series-tt0944947,series-tt3032476). Start with Breaking Bad, Game of Thrones and Better Call Saul. Switch between sources or season averages, then copy a link to your comparison.

## Share a chart

Open **Share** on a title page. The **Video**, **Portrait** and **Landscape** tabs combine the cover and banner, when available, with ratings and a labelled episode heatmap. The current season, source and axis selection carry over. Use the arrows to select a section of a long series. Add a headline, a handle and your choice of colour.

Your browser creates the personalized files locally. Export a silent 5, 7 or 10 second MP4 or WebM at 1080 × 1920 for TikTok, YouTube Shorts and Instagram Reels, or download a portrait (1080 × 1920) or landscape (1200 × 630) PNG. Use the share sheet on supported devices. Copied links and their public preview cards do not include your handle or headline.

<details>
<summary><strong>Sharing Studio and audience polls</strong></summary>

[Open the sharing studio](https://www.watchpeak.app/studio) to preview a Reel, pick a single title or rotate through the current top ten, and simulate a calendar in your time zone. Paid accounts can save drafts. Automatic posting and insights require a configured [Instagram Login integration](docs/instagram.md) and each member’s permission. The studio shows whether the installation is connected.

The Studio can match a track to a genre, rotate daily or use a track you choose. Its [268 excerpts by Scott Buckley](public/music/CREDITS.md) are licensed under CC BY 4.0. Keep the artist credit when sharing a download.

To see how your audience would rate a season, [start a poll](https://www.watchpeak.app/workspace). Poll votes stay separate from the public score.

</details>

Each source gets equal weight in the overall score. Missing episodes stay blank. Steam positive review percentages are shown separately. [How ratings are calculated](https://www.watchpeak.app/methodology)

Watch Peak follows your browser’s language preferences and falls back to English. Choose a language to remember it on this device or select **Use browser language** to reset it. A link with an explicit language applies only to that visit.

[English](https://www.watchpeak.app/?lang=en) · [Français](https://www.watchpeak.app/?lang=fr) · [Español](https://www.watchpeak.app/?lang=es) · [Deutsch](https://www.watchpeak.app/?lang=de) · [Italiano](https://www.watchpeak.app/?lang=it) · [Português do Brasil](https://www.watchpeak.app/?lang=pt)

## Install Watch Peak

Open [Watch Peak](https://www.watchpeak.app/) in your browser. When installation is available, choose **Install Watch Peak** in the mobile menu or the page footer. On iPhone and iPad, open Safari and choose **Share → Add to Home Screen → Add**.

The installed app opens in its own window and follows the same releases as the website. Fresh ratings and the Studio require a connection. If you lose connectivity, the offline screen lets you retry the same page. The service worker never saves account pages, API responses or drafts.

Use the download button beside a title’s rating sources to save its public scores and episode grid. [Offline titles](https://www.watchpeak.app/offline) are local to the device and may be cleared by your browser. Open a title online to update its copy.

## REST API and MCP server

[Try the console](https://www.watchpeak.app/api) or [download OpenAPI](https://www.watchpeak.app/openapi.json). Search and audience ratings work without a key. Look up a title, then request the first season across sources or filter it to IMDb.

```sh
curl -sS 'https://www.watchpeak.app/v1/titles?q=Breaking%20Bad'
curl -sS 'https://www.watchpeak.app/v1/audience/series-tt0903747?season=1'
curl -sS 'https://www.watchpeak.app/v1/audience/series-tt0903747?season=1&source=IMDb'
```

Connect an assistant to `https://www.watchpeak.app/mcp` over Streamable HTTP. Ask it to run `find_titles`, then `audience_ratings` with `season=1`. Each source includes its original rating, a normalized score and a count when published. Steam's percentage of positive reviews is reported separately. Studio adds comparison, community rating history and analysis of your own scores. [Preview the analysis locally in your browser](https://www.watchpeak.app/api#analyze_ratings) or [read the API guide in French](docs/api.md).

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

For [personal, non-commercial use](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX), run `npm run imdb:local` after installing dependencies. Watch Peak downloads the [daily ratings and episode files](https://data.imdb.com/non-commercial-datasets/) directly from IMDb. No provider key or AWS account is needed. Open the [IMDb episode grid](http://127.0.0.1:8091/title/series-tt0903747?source=IMDb) or [inspect the import](http://127.0.0.1:8091/api/health).

The personal server runs on loopback, keeps the index in SQLite and does not connect to Supabase. While running it checks for a new release every five minutes and every minute once the current publication is 22 hours old. An unchanged file requires only a conditional HEAD request. Its [lookup endpoints](docs/connecteurs.md#imdb-en-local) are local only.

[Watch Peak’s hosted episode grid](https://www.watchpeak.app/title/series-tt0903747?source=IMDb) uses the latest verified release until its replacement passes validation. Hosted display is disabled by default and requires [separate rights and configuration](docs/connecteurs.md#imdb). The repository and Docker image contain no IMDb files. The personal dataset is excluded from audience responses. On hosted instances, set `AUDIENCE_SOURCES` to the comma-separated list of providers you can include in REST and MCP. Without this setting, the audience tools use all active providers.

<details>
<summary><strong>Set up accounts, voting and deployment</strong></summary>

1. Apply the [Supabase migrations](supabase/migrations) in filename order. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `PUBLIC_URL` in `.env`.
2. Allow `/auth/callback` on your public origin in Supabase Auth. Keep server secrets out of Git and the `public/` directory.
3. For Fly.io, copy [fly.example.toml](fly.example.toml) to `fly.toml` and set your app name and public URL. For other hosts, use the [Dockerfile](Dockerfile).

Use only providers you’re authorised to access. To refresh local catalogue data, run `npm run refresh` and `npm run editorial`, then restart the server. The generated `server/*.local.json` files stay out of version control.

Stripe is optional. Payments are off by default. See the [self-hosting guide in French](docs/hosting.md) for authentication, deployment and billing. The [GitHub Actions workflow](.github/workflows/deploy.yml) tests pull requests. Only the original repository deploys its tested main branch to Watch Peak. Forks use their own hosting, credentials and data.

</details>

## Community data

[Explore member profiles](https://www.watchpeak.app/community) or [choose which ratings to share](https://www.watchpeak.app/profile). Each title and episode has its own discussion with replies, spoiler controls and reactions. See the [community guide](docs/community.md) for visibility, moderation and optional review imports.

Use [community_ratings](https://www.watchpeak.app/api#community_ratings) for Watch Peak members’ scores and counts. This endpoint remains available for existing clients.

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
