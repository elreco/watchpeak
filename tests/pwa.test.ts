import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { manifest, installQR } from '../server/pwa.ts'
import { locales, languages, localURL, translator } from '../shared/locale.ts'
import { htmlPage, resolvePage } from '../server/html.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import type { Title } from '../shared/model.ts'
import { copies, snapshot, storeCopy, readCopy, removeCopy } from '../src/device.ts'

const origin = 'https://watchpeak.example'

test('Une seule app, avec démarrage, aide et raccourcis dans les six langues', async () => {
  for (const locale of locales) {
    const app = manifest(locale)
    assert.equal(app.id, '/')
    assert.equal(app.scope, '/')
    assert.equal(app.display, 'standalone')
    assert.equal(app.lang, languages[locale].tag)
    assert.equal(app.start_url, localURL('/', locale))
    assert.deepEqual(
      app.shortcuts.map((item) => item.url),
      ['/watchlist', '/compare', '/studio', '/offline'].map((path) => localURL(path, locale)),
    )
    const page = await resolvePage('/install', origin, new URLSearchParams({ lang: locale }))
    assert.equal(page.status, 200)
    const head = htmlPage('<!--page-head-->', page, '')
    assert.ok(head.includes('rel="manifest" href="' + localURL('/manifest.webmanifest', locale) + '"'))
    assert.ok(head.includes('rel="canonical" href="' + origin + localURL('/install', locale) + '"'))
    assert.ok(
      head.includes(translator(locale)('Installer Watch Peak sur iPhone, Android et ordinateur')),
    )
    assert.equal(
      returnPathAfterLogin('/install?lang=' + locale + '&token_hash=hidden'),
      localURL('/install', locale),
    )
    assert.match(installQR(origin, locale), /^<svg/)
  }
})

test('Les icônes PNG ont les dimensions annoncées, avec une icône adaptable distincte', () => {
  const { icons } = manifest('fr')
  assert.deepEqual(
    icons.map((icon) => [icon.sizes, icon.purpose]),
    [
      ['192x192', 'any'],
      ['512x512', 'any'],
      ['512x512', 'maskable'],
    ],
  )
  for (const icon of [...icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
    const file = readFileSync('public' + icon.src)
    assert.equal(file.toString('ascii', 1, 4), 'PNG')
    assert.equal(file.readUInt32BE(16) + 'x' + file.readUInt32BE(20), icon.sizes)
  }
})

const sample: Title = {
  id: 'series-tt0903747',
  name: 'Breaking Bad',
  year: '2008',
  kind: 'series',
  genres: [],
  fetchedAt: '2026-01-01',
  poster: 'https://example.com/image.jpg',
  ratings: [
    {
      source: 'Watch Peak',
      url: '',
      via: 'account',
      raw: '8.2/10',
      count: 12,
      value: 8.2,
      distribution: [1, 3],
    },
  ],
  episodes: [
    { s: 1, e: 2, name: 'Episode 2', scores: {}, date: '2020' },
    {
      s: 1,
      e: 1,
      name: 'Episode 1',
      scores: { IMDb: 9, TVmaze: 8 },
      image: 'https://example.com/episode.jpg',
    },
  ],
}

test('Copie volontaire limitée au titre public, aux scores et à la grille, sans données privées', () => {
  const data = new Map<string, string>([['session', 'private']])
  const storage = {
    get length() {
      return data.size
    },
    key: (n: number) => [...data.keys()][n] ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    getItem: (key: string) => data.get(key) ?? null,
    removeItem: (key: string) => data.delete(key),
    clear: () => data.clear(),
  } as Storage
  const received = { ...sample, user: { id: 'private' }, comments: ['private'] }
  storeCopy(storage, received)
  const saved = readCopy(storage, sample.id)!
  assert.deepEqual(
    saved.episodes.map((ep) => ep.v),
    [8.5, null],
  )
  assert.equal(saved.score, 8.2)
  assert.doesNotMatch(JSON.stringify(saved), /account|private|distribution|jpg|2020|fetchedAt/)
  assert.throws(() =>
    snapshot({ ...sample, imdbDaily: { personal: true, runDate: 'a', publishedAt: 1 } }),
  )
  assert.throws(() => storeCopy(storage, { ...sample, name: 'x'.repeat(1_000_001) }))
  assert.equal(copies(storage)[0].name, sample.name)
  storeCopy(storage, { ...sample, name: 'Updated' })
  assert.equal(copies(storage).length, 1)
  assert.equal(copies(storage)[0].name, 'Updated')
  removeCopy(storage, sample.id)
  assert.equal(copies(storage).length, 0)
  assert.equal(data.get('session'), 'private')
  data.set('watchpeak.offline.v1.' + sample.id, '{')
  assert.deepEqual(copies(storage), [])
})

test('Le service worker conserve uniquement le lecteur et ne remplace jamais une réponse HTTP', async () => {
  const handlers: Record<string, (event: unknown) => void> = {}
  let online: Response | undefined = new Response('fresh')
  const fallback = new Response('offline')
  let installed: string[] = []
  const deleted: string[] = []
  const cache = {
    open: async () => ({
      addAll: async (requests: Request[]) => {
        installed = Array.from(requests, (r) => new URL(r.url).pathname)
      },
    }),
    keys: async () => ['foreign', 'watchpeak-reader-old', 'watchpeak-reader-v2'],
    delete: async (name: string) => {
      deleted.push(name)
    },
    match: async (path: string) => (path === '/offline' ? fallback : undefined),
  }
  runInNewContext(readFileSync('server/service-worker.js', 'utf8'), {
    version: 'v2',
    files: ['/assets/reader.js'],
    URL,
    Request: class extends Request {
      constructor(url: string, options: RequestInit) {
        super(new URL(url, origin), options)
      }
    },
    self: {
      location: { origin },
      registration: { active: true },
      addEventListener: (name: string, fn: (event: unknown) => void) => {
        handlers[name] = fn
      },
      clients: { claim() {} },
    },
    caches: cache,
    fetch: async () => {
      if (!online) throw Error('offline')
      return online
    },
  })
  for (const name of ['install', 'activate']) {
    let done: Promise<void> | undefined
    handlers[name]({
      waitUntil: (p: Promise<void>) => {
        done = p
      },
    })
    await done
  }
  assert.deepEqual(installed, ['/offline', '/assets/reader.js'])
  assert.deepEqual(deleted, ['watchpeak-reader-old'])
  function load(path: string, options: Partial<Request> = {}) {
    let result: Promise<Response> | undefined
    handlers.fetch({
      request: {
        url: new URL(path, origin).href,
        method: 'GET',
        mode: 'navigate',
        headers: new Headers(),
        ...options,
      },
      respondWith: (response: Promise<Response>) => {
        result = response
      },
    })
    return result
  }
  assert.equal(await load('/'), online)
  online = Response.redirect(origin + '/install')
  assert.equal(await load('/'), online)
  online = new Response('missing', { status: 404 })
  assert.equal(await load('/title/bad'), online)
  online = undefined
  for (const path of [
    '/',
    '/watchlist?lang=en',
    '/title/series-tt0903747?source=IMDb',
    '/offline?lang=de',
  ])
    assert.equal(await load(path), fallback)
  for (const path of [
    '/api/reels',
    '/api/billing',
    '/ui/title/id',
    '/auth/callback?code=secret',
    '/workspace?checkout=ok',
    '/?token_hash=secret',
    '/mcp',
    '/assets/main.js',
    '/health',
    '/v1/ratings/id',
    'https://other.example/',
  ])
    assert.equal(load(path), undefined)
  assert.equal(load('/', { method: 'POST' }), undefined)
  for (const locale of locales) assert.equal(await load('/watchlist?lang=' + locale), fallback)
  assert.equal(load('/profile', { headers: new Headers({ authorization: 'Bearer token' }) }), undefined)
  assert.equal(load('/title/series-tt0903747', { mode: 'cors' }), undefined)
})
