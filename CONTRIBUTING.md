# Contributing to Watch Peak

Use Node.js 24 and run `npm ci`, `npm test` and `npm run build` before proposing a change. Describe the user-visible result, the affected routes, and how you tested them. Include screenshots for visual changes, with personal data removed.

Keep interface text in the six locales in `shared/messages.json`. Check keyboard navigation, small screens and reduced motion. A missing rating must remain missing. Provide source and freshness information with any new rating connector. Use synthetic fixtures.

Use forward-only migrations and add database tests for new grants or changes to visibility. Never put provider credentials, customer records or production configuration into a pull request. By contributing, you agree to publish your contribution under AGPL-3.0-only.
