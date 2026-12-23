import type { Title } from './model.ts'

export const refreshMs = 120000
export const maxAgeMs = 300000
export const maxProviderAgeMs = 3600000
export function needsObservation(source: string) {
  return source === 'IMDb' || source === 'AlloCiné' || source === 'AlloCiné presse'
}
function expiresAt(source: string, time?: number) {
  if (needsObservation(source)) return Number.isFinite(time) ? time! + maxAgeMs : 0
  return time === undefined ? Infinity : time + maxProviderAgeMs
}
export function fresh(stamp: unknown, now = Date.now()) {
  const time = typeof stamp === 'string' ? Date.parse(stamp) : NaN
  return Number.isFinite(time) && time <= now + 30000 && now - time < maxAgeMs
}
// Retain discovery metadata and episode positions during an outage, never a stored score.
export function withoutScores(t: Title): Title {
  const { peak, ...rest } = t
  return {
    ...rest,
    cached: true,
    ratings: [],
    episodes: t.episodes.map(({ imdbVotes, cacheAt, ...ep }) => ({ ...ep, scores: {} })),
  }
}
export function currentTitle(t: Title, now: number) {
  if (t.cached || (now && !fresh(t.fetchedAt, now))) return withoutScores(t)
  if (!now) return t
  // A title and its seasons can come from different cache entries. Expire them independently.
  const ratings = t.ratings.filter((r) => now < expiresAt(r.source, r.cacheAt))
  const peak = now >= expiresAt('TVmaze', t.peak?.cacheAt) ? undefined : t.peak
  let changed = false
  const episodes = t.episodes.map((ep) => {
    const expired = Object.keys(ep.scores).filter(
      (source) => now >= expiresAt(source, ep.cacheAt?.[source]),
    )
    if (!expired.length) return ep
    const scores = { ...ep.scores }
    const cacheAt = { ...ep.cacheAt }
    for (const source of expired) {
      delete scores[source]
      delete cacheAt[source]
    }
    changed = true
    return { ...ep, scores, cacheAt, imdbVotes: scores.IMDb ? ep.imdbVotes : undefined }
  })
  if (!changed && ratings.length === t.ratings.length && peak === t.peak) return t
  return { ...t, ratings, peak, episodes }
}

export function cacheAge(time: number, now: number, tag: string) {
  const minutes = Math.floor(Math.max(0, now - time) / 60000)
  const format = new Intl.NumberFormat(tag, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
  return (minutes ? '' : '< ') + format.format(minutes || 1)
}

// An exported card can contain both a title score and episode scores.
export function scoreDeadline(t: Title) {
  let deadline = t.cached ? Infinity : Date.parse(t.fetchedAt) + maxAgeMs
  for (const r of t.ratings) deadline = Math.min(deadline, expiresAt(r.source, r.cacheAt))
  for (const ep of t.episodes)
    for (const source of Object.keys(ep.scores))
      deadline = Math.min(deadline, expiresAt(source, ep.cacheAt?.[source]))
  return deadline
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
