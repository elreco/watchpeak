# Watch Peak

Explore movie, series, anime and game ratings. Compare episodes in a heatmap, plot a season, run an audience poll or read community aggregates over REST and MCP. The interface supports French, English, Spanish, German, Italian and Brazilian Portuguese.

[Hosted app](https://www.watchpeak.app) · [Self-hosting guide](docs/hosting.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## Local development

Use Node.js 24. Copy the example configuration and run the development server.

```sh
cp .env.example .env
npm ci
npm run dev
```

Open [the local app](http://127.0.0.1:8080). The catalogue uses a small fixture with episode numbers and no archived ratings. Provider access and coverage vary. Add your own credentials only for services you are authorised to use. Optional artwork is loaded from the providers at runtime.

For accounts and voting, apply the migrations in order to your own Supabase database and supply your project URL and publishable key. For production, set PUBLIC_URL, configure the authentication return URL, and use the Dockerfile or run the commands below after stopping the development server.

```sh
npm test
npm run build
npm start
```

The service works without Stripe. Optional billing covers hosted features for members, creators and API clients. Payment collection is off by default. The dashboard, campaigns and REST/MCP endpoints use community data. Never commit your .env file, deployment secrets or account data.

## Deployment files

Copy `fly.example.toml` to `fly.toml` and configure your own app and public URL. Use `npm run refresh` and `npm run editorial` to generate local catalogue files in `server/*.local.json` if you have the required provider access. Restart the server to load them. These files and optional provider artwork stay out of version control. Files under `public/` are served to visitors, so keep secrets elsewhere.

## Source and licence

The source is available under [AGPL-3.0-only](LICENSE). See [notices](NOTICE.md) for branding and third-party rights. The official service is maintained separately from installations run by others. Contributions and issue reports are welcome.
