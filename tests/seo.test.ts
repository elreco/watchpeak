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
import { locales, localURL } from '../shared/locale.ts'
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
    indexPaths.flatMap((p) => locales.map((l) => origin + localURL(p, l))),
  )
  for (const path of otherPaths) assert.ok(!map.includes(origin + path))
  assert.doesNotMatch(map.slice(map.indexOf('<urlset')), /[?&](?!lang=)|\/ui\/|\/v1\/|\/mcp/)
  for (const [, url, links] of map.matchAll(/<loc>(.*?)<\/loc>([\s\S]*?)<\/url>/g)) {
    const path = new URL(url).pathname
    for (const l of locales)
      assert.ok(
        links.includes(
          'hreflang="' + (l === 'pt' ? 'pt-BR' : l) + '" href="' + origin + localURL(path, l) + '"',
        ),
      )
    assert.ok(links.includes('hreflang="x-default" href="' + origin + path + '"'))
  }
  assert.ok(robots(origin).includes('Sitemap: ' + origin + '/sitemap.xml'))
  assert.ok(robots(origin).includes('Allow: /ui/card/'))
  for (const pick of picks) assert.ok(guide(origin).includes(origin + titlePath(pick)))
  assert.equal(redirectPath('/rankings'), '/rankings/series')
  assert.equal(redirectPath('//inconnu/'), undefined)
  assert.equal(redirectPath(page.path + '/'), page.path)
})

test('Collections ordonnées comme les liens publics et sélection disponible hors ligne', () => {
  const list = graph(base).at(-1).mainEntity
  assert.deepEqual(
    list.itemListElement.map((x: { url: string }) => x.url),
    featuredPicks.map((id) => origin + '/title/' + id),
  )
  const top = graph({ ...base, path: '/rankings/movies' }).at(-1)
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
  for (const path of [...otherPaths, '/title/inconnu', '/inconnu']) {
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

test('Each language has one canonical page, including season references in JSON-LD', () => {
  for (const locale of locales) {
    const sample = {
      ...page,
      locale,
      title: { ...title, cast: [{ id: 17419, name: 'Bryan Cranston' }] },
    }
    const head = pageHead(sample)
    assert.equal((head.match(/rel="canonical"/g) ?? []).length, 1)
    assert.equal((head.match(/hreflang=/g) ?? []).length, 7)
    assert.equal((head.match(/og:locale:alternate/g) ?? []).length, 5)
    assert.ok(head.includes('rel="canonical" href="' + origin + localURL(page.path, locale) + '"'))
    const entity = graph(sample)[2]
    assert.equal(entity.actor[0].url, origin + localURL('/person/17419', locale))
    assert.equal(entity.containsSeason[0].url, origin + localURL(page.path + '?season=1', locale))
  }
  assert.equal(
    graph({ ...base, path: '/api' }).at(-1).mainEntity.documentation,
    origin + '/openapi.json',
  )
})

test('Person pages show only validated cast and unique public credits', async () => {
  const { castMembers } = await import('../server/screen.ts')
  const { filmography } = await import('../server/people.ts')
  const row = { id: 123, name: 'Test', profile_path: '/me.jpg', email: 'private', birthday: 'private' }
  const credit = { id: 54, title: 'Film', media_type: 'movie', release_date: '2022-05-04' }
  assert.equal(castMembers([row, row, { ...row, adult: true, id: 2 }, { id: 4 }]).length, 1)
  const data = {
    ...row,
    combined_credits: {
      cast: [credit, { ...credit, id: 20, adult: true }, { ...credit, id: -2 }],
      crew: [
        { ...credit, job: 'Producer' },
        {
          id: 2,
          name: 'Show',
          media_type: 'tv',
          first_air_date: '2007-06-11',
          job: 'Director',
          popularity: 5,
        },
      ],
    },
  }
  const person = filmography(123, data)!
  assert.deepEqual(
    person.credits.map((c) => c.path),
    ['/titles/tv/2', '/titles/movie/54'],
  )
  assert.doesNotMatch(JSON.stringify(person), /private/)
  assert.throws(() => filmography(122, data))
  assert.throws(() => filmography(123, row))
  assert.equal(filmography(123, { ...data, adult: true }), undefined)
  const profile = { ...base, person, path: '/person/123', locale: 'en' as const }
  assert.equal(graph(profile)[2]['@type'], 'Person')
  assert.equal(graph(profile)[2].name, 'Test')
  assert.match(pageHead(profile), /filmography/i)
  assert.match(pageHead({ ...profile, person: { ...person, credits: [] } }), /noindex/)
})

test('Old TMDB links require a verified mapping and never forward opaque URL parameters', async (t) => {
  const { legacyMatch, legacyDestination } = await import('../server/legacy.ts')
  const query = new URLSearchParams('type=tv&season=3&lang=en&label=private&token=private')
  for (const s of [
    '/show/00',
    '/show/2/other',
    '/titles/book/2',
    '/title/tv-3',
    '/title/series-tt0903747',
    '/titles/tv/12/a/other',
    '/titles/tv/15//review',
  ])
    assert.equal(legacyMatch(s, query), undefined)
  assert.equal(legacyMatch('/show/9', new URLSearchParams('type=tv&type=movie')), undefined)
  assert.equal(legacyMatch('/show/9', new URLSearchParams()), undefined)
  const cases = [
    ['/titles/tv/1396/breaking-bad', '/title/series-tt0903747?season=3&lang=en'],
    ['/show/1396/review', '/title/series-tt0903747?season=3&lang=en#discussion'],
    ['/titles/movie/157336/review', '/title/movie-tt0816692?lang=en#discussion'],
    ['/title/movie-157336', '/title/movie-tt0816692?lang=en'],
  ]
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    if (url.pathname === '/3/tv/1396/external_ids')
      return Response.json({ id: 1396, imdb_id: 'tt0903747' })
    if (url.pathname === '/3/movie/157336/external_ids')
      return Response.json({ id: 157336, imdb_id: 'tt0816692' })
    if (url.pathname.includes('/3/movie/6/')) return Response.json({ id: 9, imdb_id: 'tt0816692' })
    return new Response('', { status: 404 })
  })
  for (const [from, to] of cases)
    assert.equal(await legacyDestination(legacyMatch(from, query)!, query), to)
  assert.equal(await legacyDestination(legacyMatch('/title/movie-300', query)!, query), undefined)
  await assert.rejects(legacyDestination(legacyMatch('/title/movie-6', query)!, query))
})

test('The current chart adds rated titles once, without future releases or unverified links', () => {
  const card = { kind: 'movie' as const, id: 'movie-tt1234567', name: 'Sample', year: '2020', votes: 12 }
  const map = sitemap(origin, [
    card,
    card,
    { ...card, id: title.id },
    { ...card, votes: undefined, id: 'movie-tt1234568' },
    { ...card, id: 'movie-tt7654321', year: '2999' },
    { ...card, id: '../../untrusted' },
  ])
  assert.equal((map.match(/<loc>/g) ?? []).length, (indexPaths.length + 1) * locales.length)
  assert.ok(map.includes(origin + '/title/movie-tt1234567?lang=en'))
  assert.doesNotMatch(map, /untrusted|tt7654321|tt1234568/)
})

test('Verified TMDB entries without an IMDb ID keep a reference, never a placeholder score', async (t) => {
  const { legacyMatch, legacyDestination } = await import('../server/legacy.ts')
  const query = new URLSearchParams('type=tv&lang=en')
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const u = new URL(input),
      id = Number(u.pathname.split('/')[3])
    if (u.pathname.endsWith('/external_ids')) return Response.json({ id, imdb_id: null })
    assert.equal(u.searchParams.get('language'), 'en-GB')
    return Response.json({
      id,
      name: 'A Series',
      first_air_date: '1997-08-02',
      adult: id === 92,
      vote_count: id === 90 ? 0 : 13,
      vote_average: id === 90 ? 0 : 7.6,
      credits: { cast: [{ id: 222, name: 'Actor' }] },
    })
  })
  const load = (id: number) => legacyDestination(legacyMatch('/show/' + id, query)!, query)
  const reference = await load(90)
  assert.ok(reference && typeof reference !== 'string')
  assert.equal(reference.name, 'A Series')
  assert.equal(reference.year, '1997')
  assert.equal(reference.cast?.length, 1)
  assert.equal(reference.sourceURL, 'https://www.themoviedb.org/tv/90')
  assert.equal(reference.rating, undefined)
  const head = pageHead({ ...base, path: '/show/90', reference })
  assert.match(head, /noindex/)
  assert.doesNotMatch(head, /canonical|application\/ld\+json/)
  const rated = await load(91)
  assert.ok(rated && typeof rated !== 'string')
  assert.equal(rated.rating?.value, 7.6)
  assert.equal(await load(92), undefined)
})

test('Filmographies put recurring roles before one-off talk show appearances', async () => {
  const { filmography } = await import('../server/people.ts')
  const role = {
    id: 1,
    media_type: 'tv',
    name: 'Drama',
    first_air_date: '2000',
    episode_count: 50,
    character: 'Character',
  }
  const cameo = {
    ...role,
    id: 2,
    episode_count: 1,
    name: 'Talk show',
    popularity: 150,
    character: 'Self - guest',
  }
  const person = filmography(5, {
    id: 5,
    name: 'Actor',
    combined_credits: { cast: [cameo, role], crew: [] },
  })
  assert.equal(person?.credits[0].name, role.name)
})
