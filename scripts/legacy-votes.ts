import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { z } from 'zod'

// Only accept the columns needed to migrate a rating. Never copy review text,
// auth metadata or a legacy user-supplied link into the destination.
const uuid = z.uuid()
const positive = z.int().positive()
const coordinate = z.int().nonnegative()
const rating = z
  .number()
  .min(0.1)
  .max(10)
  .refine((n) => Number.isInteger(10 * n))
const review = z.object({
  user_id: uuid,
  tmdb_tv_id: positive,
  media_type: z.enum(['tv', 'movie']),
  rating,
  updated_at: z.iso.datetime({ offset: true }),
})
const episode = review
  .extend({
    season_number: coordinate,
    episode_number: positive,
    movie_id: coordinate,
  })
  .refine((row) => (row.media_type === 'movie') === row.movie_id > 0)
const snapshot = z.object({
  title: z.array(review),
  episode: z.array(episode),
  profiles: z.array(z.object({ id: uuid, is_private: z.boolean() })),
})
const beforeVote = z.object({
  user_id: uuid,
  title_id: z.string(),
  season: coordinate,
  episode: coordinate,
  score: rating,
  is_private: z.boolean().default(false),
})
type Legacy = z.infer<typeof episode>
type Vote = z.infer<typeof beforeVote>
type Reason = 'superseded' | 'existing' | 'unmapped'
type Episode = [number, number, string | null, string, number]
type Show = { id: string; episodes: Map<string, Episode>; ambiguous?: Set<string>; ordered?: Episode[] }
export type Catalog = {
  titles: Map<string, Show>
  maze: Map<string, Show>
}
const position = (s: number, e: number) => s + 'x' + e
const voteKey = (v: Vote) => [v.user_id, v.title_id, v.season, v.episode].join(':')
const archivedKey = (r: Legacy) =>
  [r.user_id, r.media_type, r.tmdb_tv_id, r.season_number, r.episode_number, r.movie_id].join(':')

const episodeData = z.tuple([positive, positive, z.string().nullable(), z.string(), positive])
function addEpisodes(show: Show, rows: Episode[]) {
  for (const raw of rows) {
    if (raw[0] === 0 || raw[1] === 0) continue
    const ep = episodeData.parse(raw)
    const key = position(ep[0], ep[1])
    const old = show.episodes.get(key)
    if (show.ambiguous?.has(key)) continue
    if (old && old[4] !== ep[4]) {
      show.episodes.delete(key)
      ;(show.ambiguous ??= new Set()).add(key)
      continue
    }
    show.episodes.set(key, ep)
  }
}

// Lookups contain only public metadata. TMDB and TVmaze IDs have separate namespaces.
export function catalog(tmdb: unknown[], maze: unknown[]): Catalog {
  const titles = new Map<string, Show>(),
    listings = new Map<string, Show>()
  for (const record of tmdb) {
    if (!Array.isArray(record)) throw Error('Invalid TMDB row')
    const [key, , status, imdb, rows] = record
    if (status === 404) continue
    if (status !== 200 || !/^(tv|movie)\/[1-9]\d*$/.test(key)) throw Error('Incomplete TMDB lookup')
    const id =
      typeof imdb === 'string' && /^tt\d{7,10}$/.test(imdb)
        ? (key.startsWith('tv/') ? 'series-' : 'movie-') + imdb
        : ''
    const item = titles.get(key) ?? { id, episodes: new Map<string, Episode>() }
    if (item.id !== id) throw Error('Conflicting title identifiers')
    addEpisodes(item, rows)
    titles.set(key, item)
  }
  for (const record of maze) {
    if (!Array.isArray(record)) throw Error('Invalid TVmaze row')
    const [tmdbId, status, tvmazeId, imdb, rows] = record
    if (status === 404) continue
    if (status !== 200) throw Error('Incomplete TVmaze lookup')
    const key = 'tv/' + tmdbId
    const parent = titles.get(key)
    if (!parent) throw Error('Unknown TVmaze parent')
    const id =
      typeof imdb === 'string' && /^tt\d{7,10}$/.test(imdb)
        ? 'series-' + imdb
        : 'tv-' + positive.parse(tvmazeId)
    if ((parent.id && parent.id !== id) || listings.has(key)) throw Error('Ambiguous TVmaze parent')
    // Without a TMDB IMDb ID, the collector requires an exact TVDB lookup.
    parent.id = id
    const item = { id, episodes: new Map<string, Episode>() }
    addEpisodes(item, rows)
    listings.set(key, item)
  }
  return { titles, maze: listings }
}

const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\bpart\s+(\d+)$/u, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, '')
function sameName(a: Episode, b: Episode) {
  const name = clean(a[3])
  return name.length > 1 && !/^(episode|part|chapter|ep)?\d+$/.test(name) && name === clean(b[3])
}
function sameDay(a: Episode, b: Episode) {
  return !!a[2] && !!b[2] && Math.abs(Date.parse(a[2]) - Date.parse(b[2])) <= 86400000
}

// Some weekly shows are numbered continuously in TMDB but by year in
// TVmaze. Require a unique broadcast day in both catalogues and at least
// two adjacent broadcasts in the same order. The UTC/local day offset
// must be identical across the sequence. Never infer a batch release.
function byCalendar(title: Show, listing: Show, src: Episode) {
  if (!src[2]) return
  const ordered = (x: Show) =>
    (x.ordered ??= [...x.episodes.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]))
  const from = ordered(title),
    to = ordered(listing)
  const hits = to.filter((e) => sameDay(src, e))
  if (hits.length !== 1 || from.filter((e) => sameDay(e, hits[0])).length !== 1) return
  const offset = Date.parse(src[2]) - Date.parse(hits[0][2]!)
  const i = from.indexOf(src),
    j = to.indexOf(hits[0])
  const days = new Set([src[2]])
  for (const direction of [-1, 1]) {
    for (let n = 1; n <= 2; n++) {
      const a = from[i + direction * n],
        b = to[j + direction * n]
      if (
        !a ||
        !b ||
        a[0] !== src[0] ||
        a[1] !== src[1] + direction * n ||
        !a[2] ||
        !b[2] ||
        Date.parse(a[2]) - Date.parse(b[2]) !== offset
      )
        break
      days.add(a[2])
    }
  }
  if (days.size >= 3) return hits[0]
}

export function resolve(row: Legacy, { titles, maze }: Catalog) {
  const film = row.media_type === 'movie'
  // Legacy movie collections saved an individual film as an "episode".
  const key = row.media_type + '/' + (row.movie_id || row.tmdb_tv_id)
  const title = titles.get(key)
  if (!title?.id) return
  const base = { user_id: row.user_id, title_id: title.id, score: row.rating }
  if (film || !row.episode_number) return { ...base, season: 0, episode: 0 }
  if (!row.season_number) return
  const pos = position(row.season_number, row.episode_number)
  const src = title.episodes.get(pos),
    listing = maze.get(key)
  if (!src || !listing || listing.id !== title.id) return
  const same = listing.episodes.get(pos)
  if (same && sameName(src, same)) return { ...base, season: same[0], episode: same[1] }
  // A streaming release can be weeks ahead of the broadcast. A unique
  // title match takes precedence over a different episode on that day.
  const to = [...listing.episodes.values()]
  const from = [...title.episodes.values()]
  const matches = to.filter((e) => sameName(src, e))
  if (matches.length) {
    const ep = matches[0]
    if (matches.length !== 1 || from.filter((e) => sameName(ep, e)).length !== 1) return
    const near = src[2] && ep[2] && Math.abs(Date.parse(src[2]) - Date.parse(ep[2])) <= 31 * 86400000
    if (!sameDay(src, ep) && !(near && ep[0] === src[0] && clean(src[3]).length >= 5)) return
    return { ...base, season: ep[0], episode: ep[1] }
  }
  // Calendar inference is only for a change of season numbering, never
  // a one-week offset within a season. Reject competing name matches.
  const ep = same && sameDay(src, same) ? same : byCalendar(title, listing, src)
  if (!ep || (ep !== same && ep[0] === src[0]) || from.some((e) => sameName(ep, e))) return
  return { ...base, season: ep[0], episode: ep[1] }
}

export function prepare(
  input: unknown,
  users: unknown,
  verifiedPairs: unknown,
  existing: unknown,
  lookup: Catalog,
) {
  const { profiles, title, episode } = snapshot.parse(input)
  const privacy = new Map(profiles.map((p) => [p.id, p.is_private]))
  const current = new Set(z.array(uuid).parse(users))
  const owners = new Map<string, string>()
  if (privacy.size !== profiles.length) throw Error('Duplicate legacy profile')
  // An operator can supply independently verified, unique one-to-one pairs only.
  // Never infer identity from display names or accept redirects for an existing UUID.
  const mapped = new Set<string>()
  for (const [from, to] of z.array(z.tuple([uuid, uuid])).parse(verifiedPairs)) {
    if (
      !privacy.has(from) ||
      current.has(from) ||
      !current.has(to) ||
      privacy.has(to) ||
      mapped.has(to) ||
      owners.has(from)
    )
      throw Error('Conflicting account match')
    owners.set(from, to)
    mapped.add(to)
  }
  const before = z.array(beforeVote).parse(existing)
  const occupied = new Set(before.map(voteKey))
  const archive: Array<Legacy & { reason: Reason }> = []
  const active = new Map<string, Vote>()
  const seen = new Set<string>(),
    voters = new Set<string>()
  const rows: Legacy[] = [
    ...title.map((t) => ({ ...t, season_number: 0, episode_number: 0, movie_id: 0 })),
    ...episode,
  ]
  // Select the latest dated rating when two collection pages point to the same film.
  // In a tie, prefer a direct rating, then use stable source coordinates.
  rows.sort(
    (a, b) =>
      Date.parse(b.updated_at) - Date.parse(a.updated_at) ||
      a.episode_number - b.episode_number ||
      archivedKey(a).localeCompare(archivedKey(b)),
  )
  for (const item of rows) {
    const user_id = owners.get(item.user_id) ?? item.user_id
    const is_private = privacy.get(item.user_id)
    if (!current.has(user_id) || is_private === undefined) throw Error('Unverified owner or profile')
    voters.add(user_id)
    const old = { ...item, user_id }
    const sourceKey = archivedKey(old)
    if (seen.has(sourceKey)) throw Error('Duplicate source row')
    seen.add(sourceKey)
    const match = resolve(old, lookup)
    if (!match) {
      archive.push({ ...old, reason: 'unmapped' })
      continue
    }
    const vote = { ...match, is_private }
    const key = voteKey(vote)
    if (occupied.has(key)) {
      archive.push({ ...old, reason: 'existing' })
      continue
    }
    if (active.has(key)) {
      archive.push({ ...old, reason: 'superseded' })
      continue
    }
    active.set(key, vote)
  }
  const votes = [...active.values()].sort(
    (a, b) => a.title_id.localeCompare(b.title_id) || a.season - b.season || a.episode - b.episode,
  )
  const report = {
    rows: rows.length,
    owners: voters.size,
    remapped: owners.size,
    retained: before.length,
    votes: votes.length,
    titles: votes.filter((v) => !v.episode).length,
    episodes: votes.filter((v) => v.episode).length,
    private: votes.filter((v) => v.is_private).length,
    fractional: votes.filter((v) => !Number.isInteger(v.score)).length,
    archived: archive.length,
    unmapped: archive.filter((v) => v.reason === 'unmapped').length,
    superseded: archive.filter((v) => v.reason === 'superseded').length,
    existing: archive.filter((v) => v.reason === 'existing').length,
  }
  if (votes.length + archive.length !== rows.length) throw Error('Incomplete plan')
  return { report, before, votes, archive }
}

if (import.meta.main) {
  const [dir, project, mode] = process.argv.slice(2)
  if (!dir || !/^[a-z]{20}$/.test(project) || (mode && mode !== '--write-plan'))
    throw Error('Expected private snapshot directory, destination project ref and optional --write-plan')
  if (statSync(dir).mode & 0o077) throw Error('Use a private directory with mode 0700')
  const read = (name: string) => readFileSync(join(dir, name), 'utf8')
  const data = (name: string) => JSON.parse(read(name + '.json'))
  const lines = (name: string) =>
    read(name + '.ndjson')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((s) => JSON.parse(s))
  try {
    const plan = prepare(
      data('source'),
      data('current'),
      data('account-proof'),
      data('before'),
      catalog(lines('tmdb'), [
        ...lines('maze'),
        ...(existsSync(join(dir, 'fallback.ndjson')) ? lines('fallback') : []),
      ]),
    )
    const json = JSON.stringify({ project, ...plan })
    console.log(plan.report)
    if (mode === '--write-plan') {
      writeFileSync(join(dir, 'plan.json'), json, { flag: 'wx', mode: 0o600 })
      console.log('Plan digest', createHash('sha256').update(json).digest('hex'))
    }
  } catch (e) {
    // Invalid records can contain personal data. Do not print their contents.
    console.error(
      e instanceof z.ZodError
        ? 'Invalid source field: ' + e.issues[0]?.path.join('.')
        : e instanceof SyntaxError
          ? 'Invalid JSON'
          : (e as Error).message,
    )
    process.exitCode = 1
  }
}
