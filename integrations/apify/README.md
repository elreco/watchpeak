# Watch Peak – TV Episode Ratings & Heatmaps

Which three episodes of a show would you watch back to back? Compare up to ten series in one run. Get a row for each numbered episode, a color-coded HTML heatmap and a JSON summary that identifies each show's peak episode and best consecutive stretch.

## Try it

Run the default example to compare Breaking Bad and Better Call Saul. No TVmaze key, subscription or proxy is required. Apify platform usage applies.

```json
{
  "shows": ["Breaking Bad", "Better Call Saul"],
  "windowSize": 3
}
```

- **shows** accepts one to ten title strings or numeric TVmaze IDs as strings. A title resolves to the closest TVmaze match. Use the ID for remakes, ambiguous titles or numeric titles. Queries resolving to the same ID count once.
- **windowSize** sets the number of consecutive episodes, from 2 to 10. The default is 3.

## Read the results

The default dataset exports as JSON, CSV or Excel. Filter **inBestRun** for a short watchlist, group by **show** and **season** to compare trends, or sort by **rating** to rank episodes.

```json
{
  "show": "Breaking Bad",
  "tvmazeId": 169,
  "season": 1,
  "episode": 1,
  "title": "Pilot",
  "airdate": "2008-01-20",
  "rating": 8.2,
  "inBestRun": false
}
```

This example shows selected columns from one snapshot. Scores can change. Each row also includes the season mean, episode source URL and data license.

In the run's key-value store, download **heatmap.html** and open it in a browser. Each season starts a new row. White borders identify the winning stretch. Dashes represent missing scores. The file works offline.

**OUTPUT** contains the best run's season, start, end and mean, the highest-rated episode, an unweighted series average, coverage counts and unresolved searches. Use the missing list to correct spelling or switch to an ID.

## Method and limitations

Only numbered episodes are included. A run must stay in one season, contain consecutive episode numbers and have a rating for every episode. The first run wins ties. Averages exclude missing scores. The best run is null if no full window qualifies. Episodes have equal weight regardless of runtime or vote count. Scores represent TVmaze users only.

The Actor uses the TVmaze public API, waits between shows and retries temporary rate limits. It needs no credentials from the user. Very recent changes may take time to appear. If the provider remains unavailable, retry the run later.

## Attribution

TVmaze supplies episode data and user ratings under CC BY-SA 4.0. The output adapts those data into summaries and heatmaps under the same license. Preserve the source and license fields when sharing the results. The Actor code is licensed under AGPL-3.0-only.
