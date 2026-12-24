import { DatabaseSync } from 'node:sqlite'
import { keyOf, type Title, type Rating } from '../../shared/model.ts'
import { dailyDeadline, withoutScores } from '../../shared/freshness.ts'
import { imdbUrl } from '../../shared/providerLinks.ts'
import { databasePath, publication } from './dataset.ts'

type Score = { rating: number; votes: number }
type EpisodeRow = Score & { imdbId: string; s: number; e: number }

export function openDataset(file = databasePath, mode: 'personal' | 'display' = 'personal') {
  const db = new DatabaseSync(file, { readOnly: true })
  const info = publication(db)
  const { publishedAt, runDate } = info
  const get = db.prepare('SELECT rating, votes FROM ratings WHERE id = ?')
  const rows = db.prepare(`
    SELECT e.season AS s, e.episode AS e, r.id AS imdbId, r.rating, r.votes
    FROM episodes e JOIN ratings r ON e.id = r.id WHERE e.parent = ? ORDER BY e.season,e.episode
  `)
  let confirmedAt: number | undefined
  const snapshot = () => ({ runDate, publishedAt, personal: mode === 'personal', confirmedAt })
  const available = (now = Date.now()) => now >= publishedAt && now < dailyDeadline(snapshot())
  const score = (id: string) => get.get(id) as Score | undefined
  const series = (id: string) => rows.all(id) as EpisodeRow[]
  function enhance(title: Title, now = Date.now()): Title {
    // Don't mix partner and daily observations, or give IMDb a second vote.
    if (
      !available(now) ||
      title.kind === 'game' ||
      title.ratings.some((r) => r.source === 'IMDb') ||
      title.episodes.some((e) => e.scores.IMDb !== undefined)
    )
      return title
    const id =
      /^(?:movie|series)-(tt\d{7,10})$/.exec(title.id)?.[1] ??
      (title.kind === 'series' ? title.imdbSeriesId : undefined)
    const main = id ? score(id) : undefined
    const source = title.cached ? withoutScores(title) : title
    const ratings: Rating[] = [...source.ratings]
    if (id && main)
      ratings.unshift({
        source: 'IMDb',
        via: 'IMDb Datasets',
        url: imdbUrl(id) + 'ratings/',
        value: main.rating,
        raw: main.rating + '/10',
        count: main.votes,
        cacheAt: publishedAt,
      })
    const mapped = new Map<string, EpisodeRow>()
    const parent = title.kind === 'series' ? id : title.imdbSeriesId
    if (parent) {
      for (const row of series(parent)) mapped.set(keyOf(row), row)
    }
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const ep of source.episodes) {
      if (seen.has(keyOf(ep))) duplicates.add(keyOf(ep))
      seen.add(keyOf(ep))
    }
    let linked = 0
    const episodes = source.episodes.map((ep) => {
      if (duplicates.has(keyOf(ep))) return ep
      const row = mapped.get(keyOf(ep))
      if (row && ep.imdbId && ep.imdbId !== row.imdbId) return ep
      // Only map a verified anime release to the first season, never the entire series.
      if (title.kind === 'anime' && ep.s !== 1) return ep
      const rating = parent ? row : ep.imdbId && score(ep.imdbId)
      if (!rating) return ep
      linked++
      return {
        ...ep,
        imdbId: row?.imdbId ?? ep.imdbId,
        imdbVotes: rating.votes,
        scores: { ...ep.scores, IMDb: rating.rating },
        cacheAt: { ...ep.cacheAt, IMDb: publishedAt },
      }
    })
    if (!main && !linked) return title
    return {
      ...source,
      cached: false,
      fetchedAt: source.cached ? new Date(now).toISOString() : source.fetchedAt,
      imdbDaily: snapshot(),
      ratings,
      episodes,
    }
  }
  return {
    info,
    available,
    score,
    series,
    enhance,
    confirm: () => {
      confirmedAt = Date.now()
    },
    close: () => db.close(),
  }
}
