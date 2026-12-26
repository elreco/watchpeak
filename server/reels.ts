import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { serviceDb } from './billing.ts'
import { accountFor, dispatch, paid, recordInsights } from './reelWorker.ts'
import { configured, connect, loginUrl, origin, seal, unseal } from './instagram.ts'
import { activeVideo } from './reelVideo.ts'
import { language, localURL } from '../shared/locale.ts'
import { validId } from '../shared/model.ts'
import { nextRuns } from '../shared/reels.ts'

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const unique = <T>(a: T[]) => new Set(a).size === a.length
export const configSchema = z
  .object({
    name: z.string().trim().min(1).max(90),
    locale: z.enum(['fr', 'en', 'es', 'de', 'it', 'pt']),
    mode: z.enum(['title', 'trending']),
    titleId: z.string().regex(validId),
    chart: z.enum(['all', 'TMDB', 'Trakt']),
    category: z.enum(['all', 'movie', 'series']),
    rank: z.int().min(0).max(10),
    source: z.string().regex(/^[\p{L}0-9 .-]{0,32}$/u),
    season: z.int().min(0).max(9999),
    page: z.int().min(1).max(9999),
    flipped: z.boolean(),
    hook: z.string().max(64),
    author: z.string().max(36),
    theme: z.enum(['violet', 'lagoon', 'rose']),
    duration: z.union([z.literal(5), z.literal(7), z.literal(10), z.literal(15)]),
    caption: z.string().max(2200),
    feed: z.boolean(),
    repeat: z.boolean(),
    days: z.array(z.int().min(1).max(7)).max(7).refine(unique),
    times: z.array(clock).min(1).max(3).refine(unique),
    start: z.iso.date(),
    end: z.union([z.literal(''), z.iso.date()]),
    zone: z
      .string()
      .max(72)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: v })
          return true
        } catch {
          return false
        }
      }),
  })
  .strict()
  .refine((c) => (c.repeat ? c.days.length > 0 && (!c.end || c.end >= c.start) : c.times.length === 1))
  .refine((c) => c.mode === 'title' || (!c.season && c.page === 1))
const edit = z.object({ id: z.uuid(), revision: z.uuid() })
const save = z
  .object({
    config: configSchema,
    edit: edit.optional(),
    activate: z.boolean(),
    target: z.string().optional(),
  })
  .strict()
const db = serviceDb!
// One time-limited review seat. The start is fixed across restarts. This is
// independent of billing, and never authorizes an Instagram publication.
export function reviewUntil(owner: string, now = Date.now()) {
  const grant = process.env.REELS_REVIEW_ACCESS?.match(/^([a-f0-9-]{36}):(\d{13})$/)
  if (!grant || grant[1] !== owner || !z.uuid().safeParse(owner).success) return null
  const start = Number(grant[2])
  const end = start + 7 * 86400000
  return now >= start && now < end ? end : null
}
const cookie = '__Host-wp-instagram'
const options = { httpOnly: true, sameSite: 'lax' as const, secure: true, path: '/' }
const studio = express.Router()
const pub = (enabled: boolean) => ({ enabled, paid: false, account: null, jobs: [], history: [] })
studio.use((_req, res, next) => {
  res.set({
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex',
  })
  next()
})
studio.get('/video/:id', (req, res) => {
  const path = activeVideo(req.params.id)
  if (!path) return res.sendStatus(404)
  res.type('video/mp4').sendFile(path)
})
studio.use(rateLimit({ windowMs: 60000, limit: 45, standardHeaders: true, legacyHeaders: false }))
studio.get('/callback', async (req, res) => {
  const cookieValue = req.headers.cookie
    ?.split(';')
    .map((x) => x.trim())
    .find((s) => s.startsWith(cookie + '='))
    ?.slice(cookie.length + 1)
  res.clearCookie(cookie, options)
  let locale = language('fr')
  try {
    if (
      !configured ||
      !db ||
      !cookieValue ||
      typeof req.query.state !== 'string' ||
      typeof req.query.code !== 'string'
    )
      throw Error()
    const state = JSON.parse(unseal(cookieValue, 'oauth'))
    locale = language(state.lang)
    if (
      state.nonce !== req.query.state ||
      state.until < Date.now() ||
      (!(await paid(state.owner)) && !reviewUntil(state.owner))
    )
      throw Error()
    const account = await connect(req.query.code, state.owner)
    const previous = await accountFor(state.owner)
    if (previous) {
      if (previous.instagram_id !== account.instagram_id)
        return res.redirect(localURL('/studio?ig=mismatch', locale))
      await db
        .from('wp_reel_accounts')
        .update(account)
        .eq('owner', state.owner)
        .eq('instagram_id', account.instagram_id)
        .select('owner')
        .single()
        .throwOnError()
    } else {
      await db.from('wp_reel_accounts').insert(account).throwOnError()
    }
    res.redirect(localURL('/studio?ig=connected', locale))
  } catch {
    res.redirect(localURL('/studio?ig=failed', locale))
  }
})
studio.post('/dispatch', async (req, res) => {
  if (!z.uuid().safeParse(req.body?.ticket).success) return res.sendStatus(403)
  res.sendStatus((await dispatch(req.body.ticket)) ? 200 : 403)
})
studio.get('/status', (_req, res) => res.json(pub(!!db && configured)))

studio.use(async (req, res, next) => {
  const bearer = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
  if (!bearer) return res.sendStatus(401)
  if (req.method !== 'GET' && (req.get('origin') !== origin || !req.is('application/json')))
    return res.sendStatus(403)
  if (!db) return res.sendStatus(503)
  const {
    data: { user },
    error,
  } = await db.auth.getUser(bearer)
  if (error || !user || user.is_anonymous) return res.sendStatus(401)
  res.locals.owner = user.id
  next()
})
studio.get('/', async (_req, res) => {
  const owner: string = res.locals.owner
  const [premium, a, jobs, history] = await Promise.all([
    paid(owner),
    accountFor(owner),
    db
      .from('wp_reel_jobs')
      .select('id,config,status,revision,next_at,last_title')
      .eq('owner', owner)
      .order('updated_at', { ascending: false })
      .throwOnError(),
    db
      .from('wp_reel_events')
      .select(
        'id,schedule_id,scheduled_at,name,title,status,reason,permalink,metrics,measured_at,username',
      )
      .eq('owner', owner)
      .order('scheduled_at', { ascending: false })
      .limit(60)
      .throwOnError(),
  ])
  return res.json({
    enabled: configured,
    paid: premium,
    reviewUntil: premium ? null : reviewUntil(owner),
    account: a
      ? {
          username: a.username,
          instagram_id: a.instagram_id,
          insights: a.insights,
          expires_at: a.expires_at,
        }
      : null,
    jobs: jobs.data,
    history: history.data,
  })
})
studio.post('/disconnect', async (_req, res) => {
  const owner: string = res.locals.owner
  // Deleting the connection stops even a worker already rendering a video.
  await db.from('wp_reel_accounts').delete().eq('owner', owner).throwOnError()
  await db
    .from('wp_reel_jobs')
    .update({ next_at: null, lock_until: null, status: 'paused', revision: randomUUID() })
    .eq('owner', owner)
    .eq('status', 'active')
    .throwOnError()
  await db
    .from('wp_reel_events')
    .update({ measure_at: null })
    .eq('owner', owner)
    .not('measure_at', 'is', null)
    .throwOnError()
  res.json({ ok: true })
})
studio.post(['/pause', '/delete'], async (req, res) => {
  const args = edit.safeParse(req.body)
  if (!args.success) return res.sendStatus(400)
  const q = db.from('wp_reel_jobs')
  const change =
    req.path === '/delete'
      ? q.delete()
      : q.update({ status: 'paused', next_at: null, lock_until: null, revision: randomUUID() })
  const { data } = await change
    .eq('owner', res.locals.owner)
    .eq('id', args.data.id)
    .eq('revision', args.data.revision)
    .select('id')
    .maybeSingle()
    .throwOnError()
  if (!data) return res.sendStatus(409)
  res.json({ ok: true })
})
studio.use(async (req, res, next) => {
  const owner = res.locals.owner
  const reviewing =
    reviewUntil(owner) &&
    req.method === 'POST' &&
    (req.path === '/login' || (req.path === '/save' && req.body?.activate === false))
  if (!reviewing && !(await paid(owner))) return res.sendStatus(403)
  next()
})
studio.post('/login', (req, res) => {
  if (!configured) return res.sendStatus(503)
  const nonce = randomBytes(32).toString('hex')
  const state = {
    owner: res.locals.owner,
    nonce,
    lang: language(req.body?.locale),
    until: Date.now() + 600000,
  }
  res.cookie(cookie, seal(JSON.stringify(state), 'oauth'), { ...options, maxAge: 600000 })
  res.json({ url: loginUrl(nonce) })
})
studio.post('/save', async (req, res) => {
  const result = save.safeParse(req.body)
  if (!result.success) return res.sendStatus(400)
  const { config, edit, activate, target } = result.data
  const owner: string = res.locals.owner
  let next_at = null
  if (activate) {
    const a = await accountFor(owner)
    if (!configured || !a || a.instagram_id !== target || Date.parse(a.expires_at) <= Date.now())
      return res.sendStatus(409)
    const time = nextRuns(config, Date.now())[0]
    if (!time) return res.sendStatus(400)
    next_at = new Date(time).toISOString()
  }
  const fields = {
    owner,
    config,
    instagram_id: activate ? target : null,
    status: activate ? 'active' : 'draft',
    next_at,
    revision: randomUUID(),
    lock_until: null,
    updated_at: new Date().toISOString(),
  }
  const table = db.from('wp_reel_jobs')
  const op = edit
    ? table.update(fields).eq('id', edit.id).eq('owner', owner).eq('revision', edit.revision)
    : table.insert(fields)
  const { data } = await op.select('id').maybeSingle().throwOnError()
  if (!data) return res.sendStatus(409)
  res.json(data)
})
studio.post('/insights', async (req, res) => {
  if (!configured || !z.uuid().safeParse(req.body?.id).success) return res.sendStatus(400)
  const { data } = await db
    .from('wp_reel_events')
    .select('*')
    .eq('id', req.body.id)
    .eq('owner', res.locals.owner)
    .eq('status', 'published')
    .maybeSingle()
    .throwOnError()
  if (!data) return res.sendStatus(404)
  await recordInsights(data)
  res.json({ ok: true })
})
studio.use((_req, res) => res.sendStatus(404))
studio.use(((_e, _req, res, _next) => {
  res.status(503).json({ error: 'studio_unavailable' })
}) as express.ErrorRequestHandler)
export { studio as reels }
