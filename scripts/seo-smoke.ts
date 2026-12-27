import assert from 'node:assert/strict'
import { locales, localURL, languages } from '../shared/locale.ts'
import { redirectPath } from '../shared/redirects.ts'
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
const mapText = await map.text()
const paths = Array.from(mapText.matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1])
assert.deepEqual(
  paths.slice(0, indexPaths.length * locales.length),
  indexPaths.flatMap((path) => locales.map((l) => base + localURL(path, l))),
)
assert.equal(new Set(paths).size, paths.length)
assert.equal(paths.length % locales.length, 0)
for (const url of paths.slice(indexPaths.length * locales.length)) {
  const parsed = new URL(url)
  assert.equal(parsed.origin, base)
  assert.match(parsed.pathname, /^\/title\/(?:movie|series)-tt\d{7,10}$/)
}
assert.equal((mapText.match(/<xhtml:link /g) ?? []).length, paths.length * (locales.length + 1))
for (const l of locales) {
  const home = localURL('/', l)
  const response = await get(home)
  assert.equal(response.headers.get('content-language'), languages[l].tag)
  const html = await response.text()
  assert.ok(html.includes('rel="canonical" href="' + base + home + '"'))
  assert.ok(html.includes('<html lang="' + languages[l].tag + '"'))
  assert.ok(html.includes('hreflang="pt-BR" href="' + base + '/?lang=pt"'))
}
const guide = await read('/llms.txt')
assert.ok(guide.includes(base + '/methodology'))
const redirects = [
  ['/index.html', '/'],
  ['/fr/', '/?lang=fr'],
  ['/en/', '/?lang=en'],
  ['/pt-BR/', '/?lang=pt'],
  ['/rankings', '/rankings/series'],
  ['/explore', '/explore/series'],
  ['/methodology/', '/methodology'],
  [
    '/titre/series-tt0903747?season=5&source=Watch+Peak&lang=fr',
    '/title/series-tt0903747?season=5&source=Watch+Peak&lang=fr',
  ],
  ['/classements/films/', '/rankings/movies'],
  ['/explorer/jeux?lang=en', '/explore/games?lang=en'],
  ['/offres?plan=plus&cycle=year', '/pricing?plan=plus&cycle=year'],
  ['/membre/Example_2', '/members/Example_2'],
  ['/communaute', '/community'],
  ['/espace?checkout=success', '/workspace?checkout=success'],
  ['/mon-profil', '/profile'],
  ['/methode', '/methodology'],
  ['/comparer?left=game-1245620', '/compare?left=game-1245620'],
  ['/liste', '/watchlist'],
  ['/vote?id=00000000-0000-0000-0000-000000000001', '/poll?id=00000000-0000-0000-0000-000000000001'],
]
for (const [url, to] of redirects) {
  const r = await get(url, 301)
  assert.equal(r.headers.get('location'), to)
}
const privatePages = [...otherPaths, '/community', '/profile', '/members/Example_2']
for (const path of [...privatePages, '/title/invalid', '/missing-page']) {
  const r = await get(path, privatePages.includes(path) ? 200 : 404)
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
  const french = localURL(path, 'fr')
  const response = await get(french)
  const html = await response.text()
  assert.ok(html.includes('rel="canonical" href="' + base + french + '"'), path)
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
  assert.equal(graph.at(-1).url, base + french)
  const main = html.match(/<main[\s\S]*?<\/main>/)?.[0]
  assert.ok(main && main.length > 140, path)
  for (const [, url] of html.matchAll(/<a [^>]*href="(\/[^"]*)"/g)) {
    const href = url.split(/[?#]/)[0]
    assert.equal(redirectPath(href), undefined, path + ' → ' + href)
    links.add(href)
  }
  if (path === '/') {
    assert.match(main, /Face à face/)
    for (const id of featuredPicks) assert.ok(main.includes('/title/' + id))
  }
  if (path.startsWith('/title/')) {
    assert.match(main, /en chiffres/)
    if (main.includes('Dernière fiche disponible')) cached++
    assert.ok(
      graph.some((n: { '@type': string }) => ['TVSeries', 'Movie', 'VideoGame'].includes(n['@type'])),
    )
  }
  if (path.startsWith('/explore/') || path.startsWith('/rankings/'))
    assert.ok(main.includes('href="/title/'), path)
}
const errors: string[] = []
const audit = async (path: string) => {
  try {
    await check(path)
  } catch (e) {
    errors.push(path + ' · ' + String(e).slice(0, 170))
  }
}
for (const path of indexPaths.filter((path) => !path.startsWith('/title/'))) await audit(path)
const pool = indexPaths.filter((path) => path.startsWith('/title/') && !path.includes('/anime-'))
await Promise.all(
  [0, 1].map(async () => {
    for (let next = pool.shift(); next; next = pool.shift()) await audit(next)
  }),
)
for (const path of indexPaths.filter((path) => path.startsWith('/title/anime-'))) await audit(path)
const filtered = await read('/title/series-tt0903747?season=5&source=TVmaze&utm_campaign=controle')
assert.ok(filtered.includes('rel="canonical" href="' + base + '/title/series-tt0903747?lang=en"'))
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
