import { DatabaseSync } from 'node:sqlite'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Express } from 'express'
import { keyOf, type Title, type Rating } from '../../shared/model.ts'
import { maxDailyAgeMs, withoutScores } from '../../shared/freshness.ts'
import { imdbUrl } from '../../shared/providerLinks.ts'
import { credit, databasePath, imdbId, publication } from './dataset.ts'

type Score = { rating: number; votes: number }
type EpisodeRow = Score & { imdbId: string; s: number; e: number }

export function openDataset(file = databasePath) {
  const db = new DatabaseSync(file, { readOnly: true })
  const info = publication(db)
  const { publishedAt, runDate } = info
  const get = db.prepare('SELECT rating, votes FROM ratings WHERE id = ?')
  const rows = db.prepare(`
    SELECT e.season AS s, e.episode AS e, r.id AS imdbId, r.rating, r.votes
    FROM episodes e JOIN ratings r ON e.id = r.id WHERE e.parent = ? ORDER BY e.season,e.episode
  `)
  const available = (now = Date.now()) => now >= publishedAt && now - publishedAt < maxDailyAgeMs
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
    const id = /^(?:movie|series)-(tt\d{7,10})$/.exec(title.id)?.[1]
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
      imdbDaily: { runDate, publishedAt },
      ratings,
      episodes,
    }
  }
  return { info, available, score, series, enhance, close: () => db.close() }
}

export function mountDataset(app: Express, current: () => ReturnType<typeof openDataset>) {
  app.use((req, res, next) => {
    if (
      !['localhost', '127.0.0.1'].includes(req.hostname) ||
      req.get('x-forwarded-host') ||
      (req.get('origin') && req.get('origin') !== 'http://' + req.get('host'))
    )
      return res.sendStatus(403)
    res.set('X-Robots-Tag', 'noindex, nofollow')
    next()
  })
  app.get('/api/health', (_req, res) => {
    const db = current()
    const { runDate, publishedAt, importedAt, totalRatings, totalEpisodes } = db.info
    const ready = db.available()
    res
      .status(ready ? 200 : 503)
      .set('Cache-Control', 'private, no-store')
      .json({
        status: ready ? 'healthy' : 'expired',
        runDate,
        lastUpdate: new Date(publishedAt).toISOString(),
        importedAt: new Date(importedAt).toISOString(),
        totalRatings,
        totalEpisodes,
        credit,
      })
  })
  app.get(['/api/ratings', '/api/episodes'], (req, res) => {
    res.set('Cache-Control', 'private, no-store')
    const episodes = req.path === '/api/episodes'
    const ids = new URLSearchParams(req.originalUrl.split('?')[1]).getAll('id')
    if (!ids.length || ids.length > (episodes ? 1 : 100) || !ids.every((id) => imdbId.test(id)))
      return res.sendStatus(400)
    const db = current()
    if (!db.available()) return res.sendStatus(503)
    res
      .set('Last-Modified', new Date(db.info.publishedAt).toUTCString())
      .set('X-IMDb-Data-Date', db.info.runDate)
      .set('X-IMDb-Attribution', credit)
    if (episodes)
      return res.json(db.series(ids[0]).map(({ s, e, ...rest }) => ({ season: s, episode: e, ...rest })))
    res.json(ids.map((imdbId) => ({ imdbId, ...(db.score(imdbId) ?? { rating: null, votes: null }) })))
  })
}

export async function startPersonal(app: Express) {
  const job = fileURLToPath(new URL('../../scripts/imdb-sync.ts', import.meta.url))
  const run = () => promisify(execFile)(process.execPath, [job], { timeout: 420000 })
  if (!existsSync(databasePath)) await run()
  let current = openDataset()
  mountDataset(app, () => current)
  // Rebuild outside the HTTP process. In-flight synchronous lookups see one complete generation.
  async function check() {
    try {
      await run()
      const next = openDataset()
      current.close()
      current = next
    } catch {
      console.warn('IMDb · échec de la synchronisation, nouvelle vérification dans 30 min')
    } finally {
      setTimeout(check, 30 * 60 * 1000).unref()
    }
  }
  void check()
  return (title: Title) => current.enhance(title)
}
