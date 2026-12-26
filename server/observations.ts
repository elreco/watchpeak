import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { currentTitle, mergeObservations } from '../shared/freshness.ts'
import type { Title } from '../shared/model.ts'

// Bounded, replaceable cache of public connector responses only. IMDb files
// have their own reader. Personal votes never pass through this store.
export function openObservations(file = ':memory:', budget = 4 * 1024 * 1024) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA cache_size=-1024;
    PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY, payload TEXT NOT NULL, bytes INTEGER NOT NULL
    );
  `)
  const select = db.prepare('SELECT payload FROM observations WHERE id=?')
  const put = db.prepare('INSERT OR REPLACE INTO observations VALUES(?,?,?)')
  const total = db.prepare('SELECT coalesce(sum(bytes),0) AS size FROM observations')
  const trim = db.prepare(
    'DELETE FROM observations WHERE rowid IN (SELECT rowid FROM observations WHERE id != ? ORDER BY rowid LIMIT 8)',
  )
  function read(id: string) {
    const row = select.get(id)
    if (!row) return
    const t = JSON.parse(String(row.payload)) as Title
    if (t.id !== id) return
    if (t.kind === 'game' && process.env.METACRITIC_DIRECT !== '1')
      t.ratings = t.ratings.filter((r) => r.source !== 'Metacritic')
    return currentTitle(t, Date.now())
  }
  function update(incoming: Title) {
    if (
      incoming.imdbDaily ||
      incoming.ratings.some((r) => r.source === 'Watch Peak') ||
      incoming.episodes.some(
        (e) => e.scores['Watch Peak'] !== undefined || e.voteCounts?.['Watch Peak'] !== undefined,
      )
    )
      throw Error('Expected upstream data only')
    const previous = read(incoming.id)
    const next = currentTitle(incoming, Date.now())
    const title = previous ? mergeObservations(previous, next) : next
    if (title.cached || title === previous) return title
    const payload = JSON.stringify(title)
    const bytes = Buffer.byteLength(payload)
    if (bytes <= budget / 4) {
      put.run(title.id, payload, bytes)
      while (Number(total.get()?.size) > budget) trim.run(title.id)
    }
    return title
  }
  return { read, update, close: () => db.close() }
}

let store: ReturnType<typeof openObservations> | undefined
export function observations() {
  if (store) return store
  if (process.env.FLY_APP_NAME) {
    try {
      const dir = join(homedir(), '.cache', 'watchpeak')
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      return (store = openObservations(join(dir, 'providers.sqlite'), 24 * 1024 * 1024))
    } catch {
      /* A read-only filesystem can still use the in-memory cache. */
    }
  }
  return (store = openObservations())
}
