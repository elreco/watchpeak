import assert from 'node:assert/strict'
import { indexPaths, otherPaths, featuredPicks } from '../shared/pages.ts'
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8080').origin
async function get(path: string, status = 200) {
  const response = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(25000) })
  assert.equal(response.status, status, path + ' · ' + response.status)
  return response
}
const read = async (path: string) => (await get(path)).text()
const robots = await read('/robots.txt')
assert.ok(robots.includes('Sitemap: ' + base + '/sitemap.xml'))
assert.match(robots, /OAI-SearchBot/)
const map = await get('/sitemap.xml')
assert.match(map.headers.get('content-type')!, /xml/)
const paths = Array.from((await map.text()).matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1])
assert.deepEqual(
  paths,
  indexPaths.map((path) => base + path),
)
const guide = await read('/llms.txt')
assert.ok(guide.includes(base + '/methode'))
const redirects = [
  ['/index.html', '/'],
  ['/classements', '/classements/series'],
  ['/explorer', '/explorer/series'],
  ['/methode/', '/methode'],
]
for (const [url, to] of redirects) {
  const r = await get(url, 301)
  assert.equal(r.headers.get('location'), to)
}
for (const path of [...otherPaths, '/titre/inconnu', '/page-absente']) {
  const r = await get(path, otherPaths.includes(path) ? 200 : 404)
  assert.match(r.headers.get('x-robots-tag')!, /noindex/)
  const html = await r.text()
  assert.doesNotMatch(html, /rel="canonical"|application\/ld\+json/)
  assert.match(html, /name="robots" content="noindex/)
}
const links = new Set<string>(),
  titles = new Set<string>(),
  descriptions = new Set<string>()
let cached = 0
const check = async (path: string) => {
  const response = await get(path)
  const html = await response.text()
  assert.ok(html.includes('rel="canonical" href="' + base + path + '"'), path)
  assert.match(html, /name="robots" content="index,follow/)
  assert.equal((html.match(/hreflang=/g) ?? []).length, 7, path)
  assert.ok(html.includes('hreflang="en" href="' + base + path + '?lang=en"'), path)
  assert.equal(html.match(/<h1(?: |>|\/)/g)?.length, 1, path)
  const title = html.match(/<title>(.+?)<\/title>/)?.[1]
  const description = html.match(/name="description" content="([^"]+)"/)?.[1]
  assert.ok(title && description && !titles.has(title) && !descriptions.has(description), path)
  titles.add(title)
  descriptions.add(description)
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)![1])[
    '@graph'
  ]
  assert.equal(graph.at(-1).url, base + path)
  const main = html.match(/<main[\s\S]*?<\/main>/)?.[0]
  assert.ok(main && main.length > 140, path)
  for (const [, url] of html.matchAll(/<a [^>]*href="(\/[^"]*)"/g)) links.add(url.split('?')[0])
  if (path === '/') {
    assert.match(main, /Face à face/)
    for (const id of featuredPicks) assert.ok(main.includes('/titre/' + id))
  }
  if (path.startsWith('/titre/')) {
    assert.match(main, /en chiffres/)
    if (main.includes('Dernière fiche disponible')) cached++
    assert.ok(
      graph.some((n: { '@type': string }) => ['TVSeries', 'Movie', 'VideoGame'].includes(n['@type'])),
    )
  }
  if (path.startsWith('/explorer/') || path.startsWith('/classements/'))
    assert.ok(main.includes('href="/titre/'), path)
}
const errors: string[] = []
const audit = async (path: string) => {
  try {
    await check(path)
  } catch (e) {
    errors.push(path + ' · ' + String(e).slice(0, 170))
  }
}
for (const path of indexPaths.filter((path) => !path.startsWith('/titre/'))) await audit(path)
const pool = indexPaths.filter((path) => path.startsWith('/titre/') && !path.includes('/anime-'))
await Promise.all(
  [0, 1].map(async () => {
    for (let next = pool.shift(); next; next = pool.shift()) await audit(next)
  }),
)
for (const path of indexPaths.filter((path) => path.startsWith('/titre/anime-'))) await audit(path)
const filtered = await read('/titre/series-tt0903747?season=5&source=TVmaze&utm_campaign=controle')
assert.ok(filtered.includes('rel="canonical" href="' + base + '/titre/series-tt0903747"'))
assert.match(filtered, /series-tt0903747\.png\?season=5&amp;source=TVmaze/)
assert.ok(!filtered.includes('utm_campaign'))
const cover = await get('/brand/watch-peak.png')
assert.equal(cover.headers.get('content-type'), 'image/png')
const png = Buffer.from(await cover.arrayBuffer())
assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
const missing = indexPaths.filter((path) => !links.has(path))
console.log(
  base,
  '·',
  titles.size,
  'titres distincts ·',
  descriptions.size,
  'descriptions ·',
  cached,
  'fiches de secours ·',
  missing.length,
  'pages orphelines',
)
if (errors.length) console.error(errors)
assert.deepEqual(missing, [])
assert.equal(errors.length, 0)
console.log(
  'Sitemap, HTML sans JS, liens, métadonnées, robots, JSON-LD, aperçus et pages privées validés.',
)
