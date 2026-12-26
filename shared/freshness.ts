import { metacriticUrl } from './providerLinks.ts'
import { retiredSource, validCount, keyOf, type Episode, type Title } from './model.ts'

// These are polling intervals. A timer never invalidates a score.
export const refreshMs = 120000
export const detailRefreshMs = 60000
export const detailCacheMs = 45000
export function needsObservation(source: string) {
  return source === 'IMDb' || source === 'AlloCiné' || source === 'Metacritic'
}
export function validObservation(stamp: unknown, now = Date.now()) {
  const time = typeof stamp === 'string' ? Date.parse(stamp) : NaN
  return Number.isFinite(time) && (!now || time <= now + 30000)
}
// Bundled catalogue entries are discovery metadata, never verified scores.
export function withoutScores(t: Title): Title {
  const { peak, imdbDaily, ...rest } = t
  return {
    ...rest,
    cached: true,
    ratings: [],
    episodes: t.episodes.map(({ imdbVotes, voteCounts, cacheAt, ...ep }) => ({ ...ep, scores: {} })),
  }
}

export function currentTitle(t: Title, now: number) {
  if (t.cached || !validObservation(t.fetchedAt, now)) return withoutScores(t)
  const missingFile =
    !t.imdbDaily && t.ratings.some((r) => r.source === 'IMDb' && r.via === 'IMDb Datasets')
  function valid(source: string, time?: number) {
    if (retiredSource(source)) return false
    if (source === 'IMDb' && missingFile) return false
    if (source === 'IMDb' && t.imdbDaily && time !== t.imdbDaily.publishedAt) return false
    return time === undefined
      ? !needsObservation(source)
      : Number.isFinite(time) && (!now || time <= now + 30000)
  }
  const ratings = t.ratings.filter(
    (r) =>
      valid(r.source, r.cacheAt) &&
      (r.source !== 'Metacritic' ||
        (t.kind === 'game' &&
          !!r.url &&
          r.url === metacriticUrl(t.metacriticSlug) &&
          validCount(r.count) &&
          Number.isFinite(r.value) &&
          r.value >= 0 &&
          r.value <= 10 &&
          !r.positive)),
  )
  let changed = false
  const episodes = t.episodes.map((ep) => {
    const invalid = Object.keys(ep.scores).filter(
      (source) => source === 'Metacritic' || !valid(source, ep.cacheAt?.[source]),
    )
    if (!invalid.length) return ep
    const scores = { ...ep.scores }
    const voteCounts = { ...ep.voteCounts }
    const cacheAt = { ...ep.cacheAt }
    for (const source of invalid) {
      delete scores[source]
      delete voteCounts[source]
      delete cacheAt[source]
    }
    changed = true
    return { ...ep, scores, voteCounts, cacheAt, imdbVotes: scores.IMDb ? ep.imdbVotes : undefined }
  })
  return !changed && ratings.length === t.ratings.length ? t : { ...t, ratings, episodes }
}

function sameEpisode(a: Episode, b: Episode) {
  if (a.imdbId && b.imdbId && a.imdbId !== b.imdbId) return false
  if (a.tvmazeUrl && b.tvmazeUrl && a.tvmazeUrl !== b.tvmazeUrl) return false
  if ((a.imdbId && a.imdbId === b.imdbId) || (a.tvmazeUrl && a.tvmazeUrl === b.tvmazeUrl)) return true
  return a.name === b.name && (!a.date || !b.date || a.date === b.date)
}

// Keep the last response per external provider. Missing data, older CDN
// responses and failures must never reset a score or its observation time.
// Watch Peak votes are always resolved separately, including withdrawals.
export function mergeObservations(previous: Title, next: Title): Title {
  if (previous.id !== next.id || previous.cached || previous.kind !== next.kind) return next
  if (next.cached || Date.parse(previous.fetchedAt) > Date.parse(next.fetchedAt)) return previous
  const priorTime = Date.parse(previous.fetchedAt)
  const incomingTime = Date.parse(next.fetchedAt)
  // The reader can be rebuilding its index when a page refreshes. Carry the
  // daily file as one generation, never mixed with a different IMDb feed.
  const keepDaily =
    previous.imdbDaily &&
    !next.imdbDaily &&
    !next.ratings.some((r) => r.source === 'IMDb') &&
    !next.episodes.some((e) => e.scores.IMDb !== undefined)
  const retain = (source: string, old?: number, incoming?: number, missing = false) => {
    if (source === 'Watch Peak' || retiredSource(source)) return false
    if (source === 'Metacritic' && previous.metacriticSlug !== next.metacriticSlug) return false
    if (source === 'IMDb' && (next.imdbDaily || previous.imdbDaily)) return !!keepDaily
    return missing || (old ?? priorTime) > (incoming ?? incomingTime)
  }
  let changed = false
  const ratings = [...next.ratings]
  for (const r of previous.ratings) {
    const i = ratings.findIndex((n) => n.source === r.source)
    if (!retain(r.source, r.cacheAt, ratings[i]?.cacheAt, i < 0)) continue
    const old = r.cacheAt === undefined ? { ...r, cacheAt: priorTime } : r
    if (i < 0) ratings.push(old)
    else ratings[i] = old
    changed = true
  }
  // When the whole grid is missing, use only its previous structure. Scores
  // are copied by the same checks as a normal update, including withdrawals.
  const grid =
    !next.episodes.length && previous.episodes.length
      ? previous.episodes.map(({ scores, cacheAt, imdbVotes, voteCounts, ...ep }): Episode => ({
          ...ep,
          scores: {},
        }))
      : next.episodes
  const index = new Map<string, Episode | null>()
  for (const e of previous.episodes) index.set(keyOf(e), index.has(keyOf(e)) ? null : e)
  const seen = new Set<string>()
  for (const ep of grid) {
    const key = keyOf(ep)
    if (seen.has(key)) index.delete(key)
    seen.add(key)
  }
  const episodes = grid.map((ep) => {
    const before = index.get(keyOf(ep))
    if (!before || !sameEpisode(before, ep)) return ep
    let row = ep
    for (const [source, value] of Object.entries(before.scores)) {
      if (!retain(source, before.cacheAt?.[source], ep.cacheAt?.[source], ep.scores[source] == null))
        continue
      if (row === ep) row = { ...ep, scores: { ...ep.scores }, cacheAt: { ...ep.cacheAt } }
      row.scores[source] = value
      if (before.voteCounts?.[source] !== undefined || ep.voteCounts?.[source] !== undefined) {
        row.voteCounts = { ...row.voteCounts }
        const n = before.voteCounts?.[source]
        if (n === undefined) delete row.voteCounts[source]
        else row.voteCounts[source] = n
      }
      row.cacheAt![source] = before.cacheAt?.[source] ?? priorTime
      if (source === 'IMDb') {
        row.imdbId = before.imdbId ?? row.imdbId
        row.imdbVotes = before.imdbVotes
      }
      changed = true
    }
    return row
  })
  if (!changed && grid === next.episodes) return next
  return { ...next, ratings, episodes, ...(keepDaily ? { imdbDaily: previous.imdbDaily } : {}) }
}

export function episodeCacheTimes(t: Title) {
  const times = new Map<string, number | undefined>()
  for (const ep of t.episodes)
    for (const source of Object.keys(ep.scores)) {
      if (source === 'Watch Peak') continue
      const time = ep.cacheAt?.[source]
      if (time === undefined || (times.has(source) && times.get(source) === undefined)) {
        times.set(source, undefined)
      } else times.set(source, Math.min(time, times.get(source) ?? Infinity))
    }
  return [...times]
}
