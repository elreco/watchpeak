import type { Express } from 'express'
import type { Title } from '../../shared/model.ts'
import { credit, imdbId } from './dataset.ts'
import type { openDataset } from './reader.ts'
import { watchDataset } from './runtime.ts'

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
        status: ready ? 'healthy' : 'unavailable',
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
  const current = await watchDataset('personal')
  mountDataset(app, () => current()!)
  return (title: Title) => current()!.enhance(title)
}
