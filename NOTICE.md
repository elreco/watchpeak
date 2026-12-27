# Watch Peak

Copyright 2026 elreco and contributors. The original source code is licensed under AGPL-3.0-only. See [LICENSE](LICENSE). Keep this notice and identify modifications. The hosted service provides a source link in the footer. When deploying a modified version, make its corresponding source and build instructions available to its users and point the footer at that version.

## Assets and data

- The [Watch Peak demo](public/demo.mp4) shows the hosted interface with third-party ratings and artwork. The code licence does not extend to those materials. Music is an edited excerpt of [A Dragon’s Lullaby (2023 Remaster)](https://www.scottbuckley.com.au/library/a-dragons-lullaby-2023/) by Scott Buckley under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), trimmed with level adjustment and fades.

- The Watch Peak name and mark identify the official service. This release grants no right to present a fork as the official service. Use your own identity for public forks.
- Peak Display and Peak Wide are renamed, Latin-subset derivatives of [Mona Sans](https://github.com/github/mona-sans), distributed under the [SIL Open Font License](public/brand/OFL-Peak.txt). [Build the web and export fonts](scripts/display-font.py) with `python3 scripts/display-font.py '/path/to/MonaSans[wdth,wght].ttf'` using [the Google Fonts source](https://github.com/google/fonts/tree/main/ofl/monasans).
- The Figtree fonts and web subset are distributed under the [SIL Open Font License](public/brand/OFL.txt). Country flags use [flag-icons](public/flags/LICENSE.txt).
- Provider marks in shared/logos.json come from [Simple Icons](https://github.com/simple-icons/simple-icons). Individual marks and the Apple and Google sign-in assets remain subject to their respective owners’ brand guidelines. [Lucide](https://lucide.dev/license) supplies interface icons.
- The project includes integrations and a small set of title identifiers. Runtime posters, artwork, episode data, platform ratings and user data are outside the code licence. Provide attribution, review each provider’s terms before use, and obtain any commercial permissions needed. [TVmaze](https://www.tvmaze.com/api#licensing) provides metadata under CC BY-SA. [TMDB](https://developer.themoviedb.org/docs/faq) has separate commercial terms. This product uses the TMDB API but is not endorsed or certified by TMDB.
- The compressed tables in `server/allocine.tsv.gz` and `server/movies.tsv.gz` use [Wikidata structured data under CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). They include identifiers (P345, P1265, P1267), original titles (P1476), and release years (P577). [Rebuild the tables](scripts/allocine-links.ts) with `npm run catalog:index`. They contain no third-party scores.
- The browser video exporter uses [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8). Its unmodified [source files](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) are available under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/).
- No payment credentials, hosted database contents, vote exports or private deployment history are required to run this project.
