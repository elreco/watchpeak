import test from 'node:test'
import assert from 'node:assert/strict'
import {
  featuredPicks,
  indexPaths,
  ordered,
  otherPaths,
  overview,
  titlePath,
  type PageData,
} from '../shared/pages.ts'
import { picks } from '../shared/picks.ts'
import { selection } from '../server/catalog.ts'
import { directory, editorial } from '../server/directory.ts'
import { guide, pageHead, robots, serialized, sitemap } from '../server/seo.ts'
import { htmlPage, redirectPath, resolvePage } from '../server/html.ts'
import { siteCard } from '../server/share.ts'
const origin = 'https://watchpeak.example'
const base: PageData = {
  path: '/',
  origin,
  status: 200,
  query: '',
  config: null,
  selection: directory(),
}
const title = selection()[0]
const page = { ...base, path: titlePath(title), title }
function graph(data: PageData) {
  return JSON.parse(pageHead(data).match(/application\/ld\+json">(.+?)<\/script>/)![1])['@graph']
}

test('Plan du site et guide des robots limités aux URL publiques stables', () => {
  const map = sitemap(origin)
  assert.equal(new Set(indexPaths).size, 13 + picks.length)
  assert.deepEqual(
    Array.from(map.matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1]),
    indexPaths.map((p) => origin + p),
  )
  for (const path of otherPaths) assert.ok(!map.includes(origin + path))
  assert.doesNotMatch(map.slice(map.indexOf('<urlset')), /\?|\/ui\/|\/v1\/|\/mcp/)
  assert.ok(robots(origin).includes('Sitemap: ' + origin + '/sitemap.xml'))
  assert.ok(robots(origin).includes('Allow: /ui/card/'))
  for (const pick of picks) assert.ok(guide(origin).includes(origin + titlePath(pick)))
  assert.equal(redirectPath('/classements'), '/classements/series')
  assert.equal(redirectPath('//inconnu/'), undefined)
  assert.equal(redirectPath(page.path + '/'), page.path)
})

test('Collections ordonnées comme les liens publics et sélection disponible hors ligne', () => {
  const list = graph(base).at(-1).mainEntity
  assert.deepEqual(
    list.itemListElement.map((x: { url: string }) => x.url),
    featuredPicks.map((id) => origin + '/titre/' + id),
  )
  const top = graph({ ...base, path: '/classements/films' }).at(-1)
  assert.equal(top.breadcrumb['@type'], 'BreadcrumbList')
  assert.deepEqual(
    top.mainEntity?.itemListElement.map((x: { name: string }) => x.name) ?? [],
    ordered(base.selection, 'movie').map((t) => t.name),
  )
  assert.equal(Object.keys(editorial.items).filter((id) => id.startsWith('series-')).length, 6)
  assert.equal(base.selection.filter((t) => t.kind === 'anime' && t.poster).length, 8)
})

test('Seules les notes globales des membres alimentent AggregateRating', () => {
  const data = graph(page)[2]
  assert.equal(data['@type'], 'TVSeries')
  assert.equal(data.containsSeason.length, 5)
  assert.equal(data.aggregateRating, undefined)
  const episode = { season: 1, episode: 2, score: 10, votes: 132 }
  assert.equal(graph({ ...page, community: [episode] })[2].aggregateRating, undefined)
  const rated = graph({
    ...page,
    community: [episode, { season: 0, episode: 0, score: 7.88, votes: 4 }],
  })[2]
  assert.deepEqual(rated.aggregateRating, {
    '@type': 'AggregateRating',
    ratingValue: 7.9,
    ratingCount: 4,
    bestRating: 10,
    worstRating: 1,
  })
  assert.doesNotMatch(overview(page.title), /62 épisodes notés/)
})

test('HTML, état initial et graphe JSON restent séparés même si le titre contient des balises', () => {
  const name = 'A <script>& "ok" </script> $&\u2028'
  const value = { ...page, title: { ...title, name } }
  const html = htmlPage('<!--page-head--><main><!--app-shell--></main><!--page-data-->', value, '$&')
  assert.ok(!html.includes(name))
  assert.equal(graph(value)[2].name, name)
  assert.deepEqual(JSON.parse(serialized({ name })), { name })
  assert.match(html, /<main>\$&<\/main>/)
  assert.equal(html.match(/<\/script>/g)?.length, 2)
})

test('Retour de connexion et pages privées exclus, erreur 404 pour les chemins inconnus', async () => {
  for (const path of [...otherPaths, '/titre/inconnu', '/inconnu']) {
    const state = await resolvePage(path, origin, new URLSearchParams('token_hash=never-print-this'))
    assert.equal(state.status, otherPaths.includes(path) ? 200 : 404)
    assert.doesNotMatch(serialized(state), /never-print-this/)
    assert.match(pageHead(state), /noindex,nofollow/)
    assert.doesNotMatch(pageHead(state), /canonical|og:title|ld\+json/)
  }
  assert.match(pageHead({ ...page, status: 503 }), /noindex/)
})

test('L’aperçu de la marque est un PNG paysage', () => {
  const png = siteCard()
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
})
