import {
  language,
  localURL,
  languages,
  localTitle,
  supportedLocale,
  resolveLocale,
  fallbackLocale,
} from '../shared/locale.ts'
import { whereToWatch } from './whereToWatch.ts'
import { watchableId } from '../shared/watch.ts'
import { trending, isTrendingId, publishedDaily } from './trending.ts'
import express from 'express'
import compression from 'compression'
import { rateLimit } from 'express-rate-limit'
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { mediaLabels } from './labels.ts'
import { detail, search, selection } from './catalog.ts'
import { startDisplay } from './imdb/runtime.ts'
import { reels } from './reels.ts'
import { billing } from './billing.ts'
import { openapi } from './openapi.ts'
import { studioRoute } from './studio.ts'
import { community, config } from './community.ts'
import { audienceRoute, findTitles } from './audience.ts'
import { mcp, votes } from './mcp.ts'
import { shareArt } from './shareArt.ts'
import { pageNumber } from '../shared/shareData.ts'
import { siteCard, renderCard } from './share.ts'
import { scope } from '../shared/share.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { currentTitle } from '../shared/freshness.ts'
import { hasTmdb } from './screen.ts'
import { legacyDestination, legacyMatch } from './legacy.ts'
import { cacheTime, optional } from './network.ts'
import { htmlPage, resolvePage, redirectPath } from './html.ts'
import { robots, guide, sitemap, isPublic } from './seo.ts'
import { manifest, installQR, buildWorker } from './pwa.ts'
import { standing } from './directory.ts'
import { flyVisitor } from './ingress.ts'
import { publicPageKey, publicRender } from './publicRender.ts'
import { type PageData } from '../shared/pages.ts'
import { picks } from '../shared/picks.ts'
import { mergeCommunity, validId } from '../shared/model.ts'

const prod = process.argv.includes('--production')
const personal = process.argv.includes('--imdb-personal')
if (personal && (!prod || process.env.FLY_APP_NAME))
  throw Error('Les fichiers IMDb sont réservés au mode personnel local.')
const port = Number(personal ? (process.env.IMDB_LOCAL_PORT ?? 8091) : (process.env.PORT ?? 8080))
const app = express()
function requestLocale(req: express.Request, res: express.Response) {
  const explicit = supportedLocale(req.query.lang)
  if (explicit) return explicit
  res.vary('Accept-Language').vary('Cookie')
  return resolveLocale(undefined, req.headers.cookie, req.get('Accept-Language'))
}
app.disable('x-powered-by')
// Only the loopback server mounts the raw file lookup routes.
if (prod && !personal) await startDisplay()
const decorate = personal ? await (await import('./imdb/local.ts')).startPersonal(app) : undefined
async function readDetail(id: string) {
  const item = await detail(id)
  return item && decorate ? decorate(item) : item
}
if (process.env.FLY_APP_NAME) {
  app.set('trust proxy', 1)
  // Fly appends the app address to X-Forwarded-For. Give Express a single
  // verified hop so unrelated visitors don't exhaust one another's quotas.
  app.use((req, _res, next) => {
    const visitor = flyVisitor(req.get('Fly-Client-IP'), req.get('CF-Connecting-IP'))
    if (visitor) req.headers['x-forwarded-for'] = visitor
    else delete req.headers['x-forwarded-for']
    next()
  })
}
if (!personal) app.use('/api/billing', billing)
app.use(compression(), express.json({ limit: '32kb' }))
app.use((_req, res, next) => {
  if (/^\/(?:health|v1|mcp|ui(?!\/card\/))(?:\/|$)/.test(_req.path)) res.set('X-Robots-Tag', 'noindex')
  if (/^\/ui\/(?:standing|title|start)(?:\/|$)/.test(_req.path)) res.set('Cache-Control', 'no-store')
  if (_req.path === '/auth/callback') res.set('Cache-Control', 'private, no-store')
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.set('X-Frame-Options', 'DENY')
  if (prod)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; worker-src 'self'; manifest-src 'self'; " +
        (config?.appleServiceId
          ? "script-src 'self' https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/; "
          : '') +
        "connect-src 'self' https://*.supabase.co; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'",
    )
  next()
})
if (!personal) app.use('/api/reels', reels)
app.get('/health', (_req, res) => res.json({ ok: true }))
app.use('/ui', rateLimit({ windowMs: 60000, limit: 100, standardHeaders: true, legacyHeaders: false }))
app.get('/ui/start', (_req, res) => res.json({ config, selection: selection() }))
app.get(
  '/ui/labels',
  rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const ids = [...new Set(String(req.query.ids ?? '').split(','))]
    if (ids.length > 12 || ids.some((id) => !validId.test(id))) return res.sendStatus(400)
    res.set('Cache-Control', 'private,max-age=3600').json(await mediaLabels(ids))
  },
)
app.get('/ui/trending', async (_req, res) =>
  res.set('Cache-Control', 'no-store').json((await trending()) ?? null),
)
app.get(
  '/ui/watch/:id',
  rateLimit({ windowMs: 60000, limit: 30, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const id = req.params.id
    if (typeof id !== 'string' || !watchableId.test(id)) return res.sendStatus(400)
    const data = await optional(whereToWatch(id))
    if (!data) return res.status(503).json({ error: 'temporarily_unavailable' })
    res.set('Cache-Control', 'private, max-age=300').json(data)
  },
)
app.get('/ui/title/:id', async (req, res) => {
  const id = req.params.id
  if (!validId.test(id)) return res.sendStatus(400)
  const item = await readDetail(id)
  if (!item) return res.sendStatus(503)
  res.json(item)
})
app.get('/ui/standing/:id', async (req, res) => {
  const id = req.params.id
  if (!picks.some((p) => p.id === id) && !isTrendingId(id)) return res.sendStatus(404)
  res.json(await standing(id))
})
app.get('/ui/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  if (q.length < 2 || q.length > 100) return res.sendStatus(400)
  res.json(await search(q))
})
app.get('/ui/votes/:id', async (req, res) => {
  if (!validId.test(req.params.id)) return res.sendStatus(400)
  const rows = await community(req.params.id)
  res
    .set('Cache-Control', 'no-store')
    .set('X-Observed-At', String(cacheTime(rows) ?? Date.now()))
    .json(rows)
})

// Same-origin rasters keep the video canvas exportable when publishers disallow cross-origin drawing.
app.get(
  '/ui/share-art/:id',
  rateLimit({ limit: 20, windowMs: 60000, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const id = req.params.id
    if (typeof id !== 'string' || !validId.test(id)) return res.sendStatus(400)
    const title = await detail(id)
    if (!title) return res.sendStatus(404)
    const art = await shareArt(title)
    res.set('Cache-Control', art.banner && art.poster ? 'private,max-age=1800' : 'no-store').json(art)
  },
)

const cards = new Map<string, { until: number; image: Promise<Buffer> }>()
app.get(
  ['/ui/card/live/:id.png', '/ui/card/:id.png'],
  rateLimit({ limit: 20, windowMs: 60000, legacyHeaders: false }),
  async (req, res) => {
    const id = req.params.id
    if (typeof id !== 'string' || !validId.test(id)) return res.sendStatus(400)
    const params = new URLSearchParams(req.originalUrl.split('?')[1])
    params.set('lang', requestLocale(req, res))
    const filter = scope(params)
    const key =
      id +
      filter.query +
      '|' +
      language(params.get('lang')) +
      '|' +
      (['story', 'portrait'].includes(params.get('format') ?? '') ? 'story' : 'landscape') +
      '|' +
      pageNumber(params.get('page'))
    let item = cards.get(key)
    if (!item || item.until <= Date.now()) {
      if (cards.size >= 24) cards.delete(cards.keys().next().value!)
      const image = Promise.all([detail(id), optional(community(id))]).then(async ([value, votes]) => {
        if (!value) throw Error('Fiche indisponible')
        const art = await shareArt(value)
        const title = currentTitle(value, Date.now())
        return renderCard(
          localTitle(mergeCommunity(title, votes ?? []), language(params.get('lang'))),
          params,
          art,
        )
      })
      const entry = { until: Date.now() + 60000, image }
      item = entry
      cards.set(key, item)
      image.catch(() => {
        if (cards.get(key)?.image === image) cards.delete(key)
      })
    }
    const png = await item.image
    res.type('png').set('Cache-Control', 'no-store').set('CDN-Cache-Control', 'no-store').send(png)
  },
)

const apiKey = process.env.WATCHPEAK_API_KEY
const digest = (s: string) => createHash('sha256').update(s).digest()
app.use(
  ['/v1', '/mcp'],
  rateLimit({
    limit: 60,
    windowMs: 60000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limit_exceeded' },
  }),
  (req, res, next) => {
    const origin = req.get('origin')
    if (origin && origin !== req.protocol + '://' + req.get('host') && origin !== process.env.PUBLIC_URL)
      return res.sendStatus(403)
    if (apiKey && !timingSafeEqual(digest(req.get('Authorization') || ''), digest('Bearer ' + apiKey)))
      return res.sendStatus(401)
    next()
  },
)
app.get('/v1/history/:id', studioRoute('community_history'))
app.post('/v1/compare', studioRoute('compare_titles'))
app.post('/v1/analyze', studioRoute('analyze_ratings'))
app.get('/v1/audience/:id', audienceRoute)
app.get('/v1/titles', async (req, res) => {
  const q = req.query.q ?? ''
  if (typeof q !== 'string' || q.length > 100)
    return res.status(400).json({ error: 'invalid_parameters' })
  res.json(await findTitles(q))
})
app.get('/v1/ratings/:id', async (req, res) => {
  if (!validId.test(req.params.id)) return res.sendStatus(400)
  res.json(await votes(req.params.id))
})
app.post('/mcp', mcp)
app.all('/mcp', (_req, res) => res.set('Allow', 'POST').sendStatus(405))
app.use(['/v1', '/ui'], (_req, res) => res.sendStatus(404))
const origin = new URL((!personal && process.env.PUBLIC_URL) || 'http://127.0.0.1:' + port).origin
app.get('/manifest.webmanifest', (req, res) =>
  res
    .type('application/manifest+json')
    .set('Cache-Control', 'no-cache')
    .send(manifest(requestLocale(req, res))),
)
const codes = new Map<string, string>()
app.get('/brand/install.svg', (req, res) => {
  const locale = requestLocale(req, res)
  if (!codes.has(locale)) codes.set(locale, installQR(origin, locale))
  res.type('svg').set('Cache-Control', 'public, max-age=3600').send(codes.get(locale))
})
app.use(['/offline', '/offline.html', '/sw.js'], (_req, res, next) => {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-cache' })
  next()
})
const schema = openapi(origin)
app.get('/openapi.json', (_req, res) => res.set('Cache-Control', 'public, max-age=600').json(schema))
let publishedMap: { chart: ReturnType<typeof publishedDaily>; xml: string } | undefined
app.get('/sitemap.xml', (_req, res) => {
  const chart = publishedDaily()
  if (!publishedMap || publishedMap.chart !== chart)
    publishedMap = { chart, xml: sitemap(origin, chart) }
  res.set('Cache-Control', 'public,max-age=600').type('application/xml').send(publishedMap.xml)
})
const files = {
  '/robots.txt': personal ? 'User-agent: *\nDisallow: /\n' : robots(origin),
  '/llms.txt': guide(origin),
}
for (const [path, body] of Object.entries(files)) {
  app.get(path, (_req, res) =>
    res.set('Cache-Control', 'public,max-age=600').type('text/plain').send(body),
  )
}
const covers = new Map<string, Buffer>()
app.get('/brand/watch-peak.png', (req, res) => {
  const locale = requestLocale(req, res)
  if (!covers.has(locale)) covers.set(locale, siteCard(locale))
  res.set('Cache-Control', 'public,max-age=86400').type('png').send(covers.get(locale))
})
app.get('/index.html', (req, res) => res.redirect(301, '/' + req.originalUrl.slice(req.path.length)))
type Renderer = (page: PageData) => string
let layout: () => Promise<{ template: string; render: Renderer }>
if (prod) {
  const template = await readFile('dist/index.html', 'utf-8')
  const offline = await readFile('dist/offline.html', 'utf-8')
  const worker = await buildWorker(offline)
  app.get('/offline', (_req, res) => res.type('html').send(offline))
  app.get('/sw.js', (_req, res) => res.type('js').send(worker))
  const { render } = await import(new URL('../dist-ssr/ssr.js', import.meta.url).href)
  layout = async () => ({ template, render })
  app.use(
    '/assets',
    express.static('dist/assets', { immutable: true, maxAge: '1y', index: false, redirect: false }),
  )
  app.use(express.static('dist', { index: false, redirect: false }))
} else {
  const vite = await (
    await import('vite')
  ).createServer({ configLoader: 'native', server: { middlewareMode: true }, appType: 'custom' })
  app.get('/offline', async (_req, res) =>
    res
      .type('html')
      .send(await vite.transformIndexHtml('/offline.html', await readFile('offline.html', 'utf8'))),
  )
  app.use(vite.middlewares)
  layout = async () => ({
    template: await vite.transformIndexHtml('/', await readFile('index.html', 'utf-8')),
    render: (await vite.ssrLoadModule('/src/ssr.tsx')).render,
  })
}
app.get(
  ['/title/{*title}', '/person/{*id}'],
  rateLimit({ limit: 80, windowMs: 60000, legacyHeaders: false }),
  (_req, _res, next) => next(),
)
app.get(/^\/(fr|en|de|es|it|pt|pt-BR)\/?$/, (req, res) =>
  res.redirect(301, localURL('/', language(req.params[0].split('-')[0]))),
)
app.get(
  /^\/(?:titles\/|show\/|(?:titre|title)\/movie-\d)/,
  rateLimit({ limit: 70, windowMs: 60000, legacyHeaders: false }),
  async (req, res, next) => {
    const query = new URLSearchParams(req.originalUrl.split('?')[1])
    const match = legacyMatch(req.path, query)
    if (!match) return next()
    if (!hasTmdb) return res.set('Retry-After', '120').sendStatus(503)
    try {
      const target = await legacyDestination(match, query, requestLocale(req, res))
      if (!target) return next()
      if (typeof target === 'string') return res.redirect(301, target)
      res.locals.reference = target
      return next()
    } catch {
      return res.set('Retry-After', '120').sendStatus(503)
    }
  },
)
app.get('/{*path}', async (req, res) => {
  const redirect = redirectPath(req.path)
  const path = redirect ?? req.path
  if (
    prod &&
    process.env.FLY_APP_NAME &&
    process.env.PUBLIC_URL &&
    req.hostname === process.env.FLY_APP_NAME + '.fly.dev' &&
    req.hostname !== new URL(origin).hostname &&
    (path === '/' ||
      /^\/(?:title|person|explore|rankings|compare|api|methodology|pricing|install)(?:\/|$)/.test(path))
  ) {
    // Keep callbacks on their original host and forward only public display parameters.
    const query = req.originalUrl.slice(req.path.length)
    if (path === '/compare' || path === '/pricing')
      return res.redirect(301, origin + returnPathAfterLogin(path + query))
    const target = path + scope(new URLSearchParams(query)).query
    return res.redirect(301, origin + localURL(target, supportedLocale(req.query.lang)))
  }
  if (redirect) return res.redirect(301, redirect + req.originalUrl.slice(req.path.length))
  const { template, render } = await layout()
  const params = new URLSearchParams(req.originalUrl.split('?')[1])
  const locale = requestLocale(req, res)
  params.set('lang', locale)
  const key =
    prod &&
    !personal &&
    !res.locals.reference &&
    !req.headers.cookie &&
    !req.headers.authorization &&
    !Array.isArray(req.query.lang)
      ? publicPageKey(path, params)
      : undefined
  const result = await publicRender(key, async () => {
    const page: PageData = res.locals.reference
      ? {
          origin,
          path,
          config,
          query: '',
          selection: [],
          status: 200,
          locale,
          reference: res.locals.reference,
        }
      : await resolvePage(path, origin, params, readDetail)
    const markup = path === '/design-system' || path === '/studio' ? '' : render(page)
    return {
      status: page.status,
      language: languages[page.locale ?? fallbackLocale].tag,
      public: !personal && isPublic(page),
      html: htmlPage(template, page, markup),
    }
  })
  res.set('Content-Language', result.language)
  if (!result.public)
    res.set({
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    })
  else res.set('Cache-Control', 'public,max-age=0,must-revalidate')
  if (result.status === 503) res.set('Retry-After', '120')
  res.status(result.status).type('html').send(result.html)
})
app.use(((err, req, res, next) => {
  if (res.headersSent) return next(err)
  res.status(err.status === 400 ? 400 : 503).json({ error: 'Service indisponible' })
}) as express.ErrorRequestHandler)
app.listen(port, prod && !personal ? '0.0.0.0' : '127.0.0.1', () =>
  console.log('Watch Peak http://127.0.0.1:' + port),
)
