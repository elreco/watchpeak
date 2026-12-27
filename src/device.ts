import { points } from '../shared/analytics.ts'
import { aggregate, isPress, validId, type Title, type Kind } from '../shared/model.ts'

// A deliberate download is local to this device. Never serialize the page or a user session.
export function snapshot(title: Title) {
  if (!validId.test(title.id) || title.imdbDaily?.personal) throw Error('Invalid title')
  return {
    id: title.id,
    name: title.name,
    kind: title.kind,
    year: title.year,
    score: aggregate(title.ratings),
    ratings: title.ratings
      .filter((r) => !isPress(r))
      .map((r) => ({
        source: r.source,
        value: r.value,
        percentage: r.positive ? r.raw : undefined,
      })),
    episodes: points(title.episodes).map(({ s, e, name, v }) => ({ s, e, name, v })),
  }
}
export type Download = ReturnType<typeof snapshot>
const prefix = 'watchpeak.offline.v1.'
const isScore = (value: unknown) =>
  value === null || (typeof value === 'number' && value >= 0 && value <= 10)

function validCopy(data: Download, id: string) {
  return (
    data?.id === id &&
    typeof data.name === 'string' &&
    typeof data.year === 'string' &&
    (['series', 'movie', 'game', 'anime'] as Kind[]).includes(data.kind) &&
    isScore(data.score) &&
    Array.isArray(data.ratings) &&
    data.ratings.every(
      (r) =>
        typeof r.source === 'string' &&
        (r.percentage ? typeof r.percentage === 'string' : isScore(r.value)),
    ) &&
    Array.isArray(data.episodes) &&
    data.episodes.every(
      (ep) =>
        typeof ep.name === 'string' && Number.isInteger(ep.s) && Number.isInteger(ep.e) && isScore(ep.v),
    )
  )
}

export function readCopy(storage: Storage, id: string): Download | undefined {
  try {
    if (!validId.test(id)) return
    const copy = JSON.parse(storage.getItem(prefix + id) || 'null')
    if (validCopy(copy, id)) return copy
  } catch {}
}

export function copies(storage: Storage) {
  const items: Download[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(prefix)) continue
    const item = readCopy(storage, key.slice(prefix.length))
    if (item) items.push(item)
  }
  return items.sort((a, b) => a.name.localeCompare(b.name))
}

export function storeCopy(storage: Storage, title: Title) {
  const copy = snapshot(title)
  const value = JSON.stringify(copy)
  if (!validCopy(copy, title.id)) throw Error('Invalid snapshot')
  // Leave storage headroom for authentication, watchlist edits and studio drafts.
  let size = value.length
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(prefix) && key !== prefix + title.id) size += storage.getItem(key)?.length ?? 0
  }
  if (size > 1_000_000) throw Error('Offline storage full')
  storage.setItem(prefix + title.id, value)
}

export function removeCopy(storage: Storage, id: string) {
  if (validId.test(id)) storage.removeItem(prefix + id)
}
