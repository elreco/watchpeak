import { DatabaseSync } from 'node:sqlite'
import { createGunzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const databasePath = join(homedir(), '.cache', 'watchpeak', 'imdb', 'ratings.sqlite')
const endpoint = 'https://datasets.imdbws.com/title.'
export const imdbId = /^tt\d{7,10}$/
export const credit = 'Information courtesy of IMDb (https://www.imdb.com). Used with permission.'
export type Publication = {
  runDate: string
  publishedAt: number
  importedAt: number
  etag: string
  totalRatings: number
  totalEpisodes: number
}

export function publication(db: DatabaseSync): Publication {
  const row = db.prepare('SELECT * FROM publication').get()
  if (!row) throw Error('Index IMDb incomplet')
  return row as Publication
}

function previousPublication(file: string) {
  if (!existsSync(file)) return
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return publication(db)
  } finally {
    db.close()
  }
}

function download(name: 'ratings' | 'episode', etag?: string) {
  return fetch(endpoint + name + '.tsv.gz', {
    headers: { 'Cache-Control': 'no-cache', ...(etag ? { 'If-None-Match': etag } : {}) },
    redirect: 'error',
    signal: AbortSignal.timeout(180000),
  })
}

// A conditional HEAD avoids spawning a worker, reading TSVs or touching Supabase
// on unchanged releases. Only rebuild once both official files are in sync.
export async function releaseStatus(previous: Publication) {
  const probe = (name: 'ratings' | 'episode') =>
    fetch(endpoint + name + '.tsv.gz', {
      method: 'HEAD',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Cache-Control': 'no-cache',
        ...(name === 'ratings' ? { 'If-None-Match': previous.etag } : {}),
      },
    })
  const head = await probe('ratings')
  if (head.status === 304) return 'current'
  if (head.status !== 200) throw Error('Publication IMDb indisponible')
  const etag = head.headers.get('etag')
  const runDate = head.headers.get('x-amz-meta-run-date')
  if (etag === previous.etag && runDate === previous.runDate) return 'current'
  if (!etag || etag === previous.etag || !runDate || runDate < previous.runDate) return 'pending'
  const episodes = await probe('episode')
  return episodes.status === 200 && episodes.headers.get('x-amz-meta-run-date') === runDate
    ? 'ready'
    : 'pending'
}
export async function releaseReady(previous: Publication) {
  return (await releaseStatus(previous)) === 'ready'
}

// Process one decompressed chunk at a time. Never load the full episode file in memory.
async function readFileRows(response: Response, header: string, row: (fields: string[]) => void) {
  if (response.status !== 200 || !response.body) throw Error('Fichier IMDb HTTP ' + response.status)
  let first = true
  let tail = ''
  const line = (s: string) => {
    if (first) {
      if (s !== header) throw Error('Colonnes IMDb inattendues')
      first = false
    } else row(s.split('\t'))
  }
  await pipeline(response.body, createGunzip(), async (chunks) => {
    for await (const chunk of chunks) {
      const lines = (tail + chunk.toString('utf8')).split(/\r?\n/)
      tail = lines.pop()!
      if (tail.length > 512) throw Error('Ligne IMDb invalide')
      for (const s of lines) line(s)
    }
  })
  if (tail) line(tail)
  if (first) throw Error('Fichier IMDb vide')
}

async function build(db: DatabaseSync, ratings: Response, runDate: string) {
  db.exec(`
    PRAGMA journal_mode=OFF;
    PRAGMA synchronous=OFF;
    PRAGMA cache_size=-16384;
    BEGIN;
    CREATE TABLE ratings (id TEXT PRIMARY KEY, rating REAL NOT NULL, votes INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE episodes (
      parent TEXT, season INTEGER, episode INTEGER, id TEXT,
      PRIMARY KEY (parent,season,episode)
    ) WITHOUT ROWID;
    CREATE TABLE publication (
      runDate TEXT, publishedAt INTEGER, importedAt INTEGER, etag TEXT,
      totalRatings INTEGER, totalEpisodes INTEGER
    );
  `)
  // One bit per numeric ID, allocated in 8 KiB pages. Keep the Fly worker small
  // while scanning millions of unrated episodes. Joins still use the full tconst.
  const rated = new Map<number, Uint8Array>()
  let total = 0
  const put = db.prepare('INSERT INTO ratings VALUES (?,?,?)')
  await readFileRows(ratings, 'tconst\taverageRating\tnumVotes', ([id, raw, count, extra]) => {
    const score = Number(raw)
    const votes = Number(count)
    if (
      !imdbId.test(id) ||
      !(score >= 1 && score <= 10) ||
      !Number.isSafeInteger(votes) ||
      votes < 1 ||
      extra !== undefined
    )
      throw Error('Note IMDb invalide')
    put.run(id, score, votes)
    const n = Number(id.slice(2))
    const page = Math.floor(n / 65536)
    if (!rated.has(page)) rated.set(page, new Uint8Array(8192))
    rated.get(page)![(n & 65535) >> 3] |= 1 << (n & 7)
    total++
  })
  const episodes = await download('episode')
  if (episodes.headers.get('x-amz-meta-run-date') !== runDate) {
    await episodes.body?.cancel()
    throw Error('Les deux fichiers IMDb ne sont pas encore synchronisés')
  }
  // Ambiguous positions have no usable link, even when both episodes have ratings.
  const link = db.prepare(`
    INSERT INTO episodes VALUES (?,?,?,?)
    ON CONFLICT(parent,season,episode) DO UPDATE SET id=NULL
  `)
  await readFileRows(
    episodes,
    'tconst\tparentTconst\tseasonNumber\tepisodeNumber',
    ([id, parent, s, e, extra]) => {
      if (
        !imdbId.test(id) ||
        !imdbId.test(parent) ||
        s === undefined ||
        e === undefined ||
        extra !== undefined
      )
        throw Error('Épisode IMDb invalide')
      const n = Number(id.slice(2))
      const bits = rated.get(Math.floor(n / 65536))
      if (!bits || !(bits[(n & 65535) >> 3] & (1 << (n & 7)))) return
      const season = Number(s),
        ep = Number(e)
      if (Number.isSafeInteger(season) && season > 0 && Number.isSafeInteger(ep) && ep > 0)
        link.run(parent, season, ep, id)
    },
  )
  const count = db.prepare('SELECT count(id) AS n FROM episodes').get()!.n
  if (!total || !count) throw Error('Import IMDb incomplet')
  db.prepare('INSERT INTO publication VALUES (?,?,?,?,?,?)').run(
    runDate,
    Date.parse(ratings.headers.get('last-modified')!),
    Date.now(),
    ratings.headers.get('etag')!,
    total,
    count,
  )
  db.exec('COMMIT')
  if (db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw Error('Index IMDb invalide')
  return publication(db)
}

// Build a private staging file, close it and atomically replace the last complete generation.
export async function syncDataset(file = databasePath) {
  const old = previousPublication(file)
  const ratings = await download('ratings', old?.etag)
  if (old && ratings.status === 304) return old
  if (ratings.status !== 200) throw Error('Notes IMDb HTTP ' + ratings.status)
  const runDate = ratings.headers.get('x-amz-meta-run-date') ?? ''
  const publishedAt = Date.parse(ratings.headers.get('last-modified') ?? '')
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(runDate) ||
    !Number.isFinite(Date.parse(runDate)) ||
    Math.abs(publishedAt - Date.parse(runDate)) > 48 * 3600000 ||
    !Number.isFinite(publishedAt) ||
    publishedAt > Date.now() + 30000 ||
    !ratings.headers.get('etag') ||
    (old && (old.publishedAt > publishedAt || old.runDate > runDate))
  ) {
    await ratings.body?.cancel()
    throw Error('Version IMDb invalide ou antérieure')
  }
  if (old?.etag === ratings.headers.get('etag')) {
    await ratings.body?.cancel()
    return old
  }
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    const db = new DatabaseSync(temp)
    const result = await build(db, ratings, runDate).finally(() => db.close())
    if (
      old &&
      (result.totalRatings < old.totalRatings * 0.9 || result.totalEpisodes < old.totalEpisodes * 0.9)
    )
      throw Error('Volume IMDb anormalement faible')
    const latest = previousPublication(file)
    if (latest && (latest.publishedAt > result.publishedAt || latest.runDate > result.runDate))
      return latest
    await rename(temp, file)
    return result
  } finally {
    await rm(temp, { force: true })
  }
}
