import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import sharp from 'sharp'
import { locales } from '../shared/locale.ts'

test('PWA · accueil stable, icônes normales et adaptatives aux dimensions annoncées', async () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.match(readFileSync('index.html', 'utf8'), /rel="manifest" href="\/manifest.webmanifest"/)
  assert.equal(manifest.id, '/')
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  const sizes = new Set<string>()
  for (const icon of manifest.icons) {
    const meta = await sharp('public' + icon.src).metadata()
    assert.equal(icon.type, 'image/' + meta.format)
    assert.equal(icon.sizes, meta.width + 'x' + meta.height)
    sizes.add((icon.purpose ?? 'any') + '-' + icon.sizes)
  }
  for (const size of ['any-192x192', 'any-512x512', 'maskable-512x512']) assert.ok(sizes.has(size))
})

function worker(fetch: () => Promise<Response>) {
  const origin = 'https://watchpeak.example'
  type RequestInfo = { url: string; method: string; mode: string }
  type Listener = (event: {
    request: RequestInfo
    respondWith: (reply: Promise<Response>) => void
  }) => void
  const handlers: Record<string, Listener> = {}
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: {
      location: { origin },
      navigator: { language: 'fr-FR' },
      addEventListener: (key: string, handler: Listener) => {
        handlers[key] = handler
      },
    },
    Response,
    URL,
    fetch,
  })
  return (path: string, method = 'GET', mode = 'navigate') => {
    let response: Promise<Response> | undefined
    handlers.fetch({
      request: { url: new URL(path, origin).href, method, mode },
      respondWith(reply) {
        response = reply
      },
    })
    return response
  }
}

test('PWA · seules les navigations du site reçoivent le secours hors ligne', async () => {
  const visit = worker(async () => {
    throw Error('offline')
  })
  for (const path of [
    '/api/reels/callback',
    '/api/billing/status',
    '/auth/callback',
    '/v1/ratings/a',
    '/ui/start',
    '/assets/main.js',
    '/health',
    '/mcp',
    'https://www.instagram.com/',
  ]) {
    assert.equal(visit(path), undefined)
  }
  assert.equal(visit('/', 'POST'), undefined)
  assert.equal(visit('/studio', 'GET', 'cors'), undefined)
  for (const lang of locales) {
    const res = await visit('/watchlist?private=secret&lang=' + lang)
    assert.equal(res?.status, 503)
    assert.equal(res.headers.get('Cache-Control'), 'no-store')
    const html = await res.text()
    assert.ok(html.includes('lang="' + lang + '"'))
    assert.ok(!html.includes('secret'))
  }
})

test('PWA · les réponses HTTP et les redirections restent intactes', async () => {
  for (const response of [
    new Response('ok'),
    new Response(null, { status: 404 }),
    Response.redirect('https://watchpeak.example/'),
  ]) {
    const visit = worker(async () => response)
    assert.equal(await visit('/'), response)
  }
})
