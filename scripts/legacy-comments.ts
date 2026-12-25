import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { resolve, catalog, type Catalog } from './legacy-votes.ts'
import { validId } from '../shared/model.ts'

const key = z.uuid()
const int = z.int().nonnegative()
const timestamp = z
  .string()
  .transform((s) => s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))
  .pipe(z.iso.datetime({ offset: true }))
const review = z.object({
  id: key,
  user_id: key,
  username: z.string().nullable(),
  is_private: z.boolean().nullable(),
  activity_visibility: z.string().nullable(),
  contains_spoilers: z.boolean(),
  comment: z
    .string()
    .min(1)
    .max(2000)
    .refine((v) => !!v.trim()),
  rating: z
    .union([
      z.number(),
      z
        .string()
        .regex(/^\d{1,2}(\.\d)?$/)
        .transform(Number),
    ])
    .pipe(z.number().min(0).max(10)),
  created_at: timestamp,
  updated_at: timestamp,
  media_type: z.enum(['tv', 'movie']),
  tmdb_tv_id: int.positive(),
  season_number: int,
  episode_number: int,
  movie_id: int,
  reactions: z.array(z.object({ user_id: key, helpful: z.boolean() })),
})
const exact = z.object({
  from: z.string().regex(/^tv\/[1-9]\d*\/\d+\/\d+$/),
  title: z
    .string()
    .regex(validId)
    .regex(/^(tv|series)-/),
  season: int.positive(),
  episode: int.positive(),
  evidence: z.string().trim().min(18),
})
export function prepareComments(
  input: unknown,
  users: unknown,
  lookup: Catalog,
  exceptions: unknown = [],
) {
  const current = new Set(z.array(key).parse(users))
  const rows = z.array(review).parse(input)
  const links = z.array(exact).parse(exceptions)
  if (new Set(links.map((l) => l.from)).size !== links.length) throw Error('Ambiguous override')
  const sources = new Set<string>(),
    handles = new Map<string, string>(),
    names = new Set<string>()
  for (const r of rows) {
    if (sources.has(r.id)) throw Error('Duplicate review')
    sources.add(r.id)
    if (!current.has(r.user_id) || r.reactions.some((v) => !current.has(v.user_id)))
      throw Error('Unknown account')
    if (new Set(r.reactions.map((v) => v.user_id)).size !== r.reactions.length)
      throw Error('Duplicate reaction')
    if (
      r.activity_visibility !== 'public' ||
      r.is_private !== false ||
      !r.username ||
      !/^[a-z0-9_]{1,24}$/i.test(r.username)
    )
      continue
    if (handles.has(r.user_id) && handles.get(r.user_id) !== r.username)
      throw Error('Conflicting handles')
    if (!handles.has(r.user_id) && !names.has(r.username.toLowerCase())) {
      handles.set(r.user_id, r.username)
      names.add(r.username.toLowerCase())
    }
  }
  return rows.map((r) => {
    if (
      (r.media_type === 'tv' && r.movie_id !== 0) ||
      (r.media_type === 'movie' && r.episode_number > 0 && !r.movie_id) ||
      (r.season_number && !r.episode_number)
    )
      throw Error('Invalid target')
    const mapped = resolve(r, lookup)
    const link = links.find(
      (l) => l.from === [r.media_type, r.tmdb_tv_id, r.season_number, r.episode_number].join('/'),
    )
    if (link && mapped) throw Error('Override conflicts with resolved target')
    const title = mapped?.title_id ?? link?.title,
      season = mapped?.season ?? link?.season,
      episode = mapped?.episode ?? link?.episode
    if (!title || !validId.test(title) || season == null || episode == null)
      throw Error('Unresolved title or episode')
    if (!handles.has(r.user_id)) handles.set(r.user_id, 'Membre_' + randomBytes(6).toString('hex'))
    const handle = handles.get(r.user_id)!
    return {
      source: r.id,
      author: r.user_id,
      handle,
      tint: createHash('sha256').update(handle).digest()[0] % 6,
      title,
      season,
      episode,
      body: r.comment,
      score: r.rating,
      spoiler: r.contains_spoilers,
      created: r.created_at,
      edited: Date.parse(r.updated_at) > Date.parse(r.created_at) + 1000 ? r.updated_at : null,
      hidden: r.is_private !== false || r.activity_visibility !== 'public',
      reactions: r.reactions.map((v) => ({ actor: v.user_id, kind: v.helpful ? 'like' : 'dislike' })),
    }
  })
}

if (import.meta.main) {
  const [dir, project, mode] = process.argv.slice(2)
  if (
    !dir ||
    !/^[a-z]{20}$/.test(project) ||
    (mode && mode !== '--write-plan') ||
    statSync(dir).mode & 0o077
  )
    throw Error('Expected private directory (0700), project and optional --write-plan')
  const read = (name: string) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
  try {
    const rows = prepareComments(
      read('legacy').rows,
      read('users'),
      catalog(read('tmdb'), read('maze')),
      existsSync(join(dir, 'overrides.json')) ? read('overrides') : [],
    )
    console.log({
      profiles: new Set(rows.map((r) => r.author)).size,
      rows: rows.length,
      public: rows.filter((r) => !r.hidden).length,
      private: rows.filter((r) => r.hidden).length,
      spoilers: rows.filter((r) => r.spoiler).length,
      reactions: rows.flatMap((r) => r.reactions).length,
    })
    if (mode) {
      const plan = JSON.stringify({ project, rows })
      writeFileSync(join(dir, 'comments.json'), plan, { mode: 0o600, flag: 'wx' })
      console.log(createHash('sha256').update(plan).digest('hex'))
    }
  } catch (e) {
    throw Error(
      e instanceof z.ZodError
        ? 'Invalid source columns'
        : e instanceof SyntaxError
          ? 'Malformed JSON'
          : e instanceof Error
            ? e.message
            : 'Import failed',
    )
  }
}
