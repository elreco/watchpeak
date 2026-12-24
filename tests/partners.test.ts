import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { aggregate, type Episode, type Title, home } from '../shared/model.ts'
import { currentTitle, maxAgeMs, scoreDeadline } from '../shared/freshness.ts'
import { allocineIds, imdbEpisodeLink, ratingLinks } from '../shared/providerLinks.ts'
import { picks } from '../shared/picks.ts'
import { cacheTime } from '../server/network.ts'
import { imdbGraph, attachImdb } from '../server/partners.ts'
import { liveRating, moreScores, unique } from '../server/ratings.ts'

function configure(t: TestContext, settings: Record<string, string>) {
  for (const [key, value] of Object.entries(settings)) {
    const old = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (old === undefined) delete process.env[key]
      else process.env[key] = old
    })
  }
}
const id = 'tt0903747'
const forGraph = { IMDB_GRAPHQL_URL: 'https://partner.example/graphql', IMDB_GRAPHQL_TOKEN: 'test' }
const score = { aggregateRating: 8.6, voteCount: 123 }
const node = (e: number) => ({
  id: 'tt900000' + e,
  series: {
    displayableEpisodeNumber: { displayableSeason: { season: 1 }, episodeNumber: { episodeNumber: e } },
  },
  ratingsSummary: score,
})
const entry = (e: number): Episode => ({ s: 1, e, name: 'Sample', scores: {} })
const secondsAgo = (s: number) => new Date(Date.now() - 1000 * s).toISOString()
const sample: Title = {
  id: home,
  name: 'Sample',
  year: '2000',
  kind: 'series',
  genres: [],
  episodes: [],
  ratings: [],
  fetchedAt: new Date().toISOString(),
}

test('Accès IMDb par épisode, avec la page de saison si l’identifiant est absent ou invalide', () => {
  const ep = { s: 5, imdbId: 'tt2301451' }
  assert.deepEqual(imdbEpisodeLink(home, ep), {
    href: 'https://www.imdb.com/title/tt2301451/ratings/',
    exact: true,
  })
  for (const imdbId of [undefined, id, 'tt2301451/../', 'javascript:void(0)']) {
    assert.deepEqual(imdbEpisodeLink(home, { ...ep, imdbId }), {
      href: 'https://www.imdb.com/title/tt0903747/episodes/?season=5',
      exact: false,
    })
  }
  assert.equal(imdbEpisodeLink(home, { s: -1 }), undefined)
  assert.equal(imdbEpisodeLink('anime-16498', { s: 1 }), undefined)
})

test('IMDb vérifie la source de chaque page, privilégie les épisodes récents et conserve leurs votes', async (t) => {
  configure(t, forGraph)
  const pages = [secondsAgo(12), secondsAgo(97)]
  const calls: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const { query, variables } = JSON.parse(String(options.body))
    calls.push([
      url,
      options.redirect,
      new Headers(options.headers).get('authorization'),
      variables,
      query.includes('order: DESC'),
    ])
    const index = calls.length - 1
    const edges = index
      ? [
          { node: node(1) },
          { node: { ...node(3), ratingsSummary: { aggregateRating: 10, voteCount: 0 } } },
        ]
      : [{ node: node(2) }]
    return Response.json({
      extensions: { observedAt: pages[index] },
      data: {
        title: {
          id,
          ratingsSummary: score,
          episodes: { episodes: { pageInfo: { endCursor: 'C', hasNextPage: true }, edges } },
        },
      },
    })
  })
  const data = await imdbGraph(id, true)
  assert.deepEqual(
    calls,
    [null, 'C'].map((after) => [forGraph.IMDB_GRAPHQL_URL, 'error', 'Bearer test', { id, after }, true]),
  )
  assert.deepEqual(data?.ratingsSummary, score)
  const episodes = [entry(1), entry(2), entry(3)]
  attachImdb(episodes, data!.episodes)
  assert.deepEqual(
    episodes.map((e) => e.imdbVotes),
    [123, 123, undefined],
  )
  assert.equal(episodes[0].scores.IMDb, 8.6)
  assert.equal(episodes[0].cacheAt?.IMDb, Date.parse(pages[1]))
  const title = {
    ...sample,
    episodes,
    ratings: [liveRating(data!.ratingsSummary, 'IMDb', 'GraphQL', '', 8.6, 10, 123)!],
  }
  const deadline = Date.parse(pages[1]) + maxAgeMs
  assert.equal(scoreDeadline(title), deadline)
  const current = currentTitle(title, deadline)
  assert.equal(current.episodes[0].imdbId, 'tt9000001')
  assert.equal(current.episodes[0].imdbVotes, undefined)
  assert.deepEqual(current.episodes[0].scores, {})
  assert.equal(current.episodes[1].scores.IMDb, 8.6)
  assert.equal(current.ratings.length, 1)
  assert.equal(currentTitle(current, Date.parse(pages[0]) + maxAgeMs).ratings.length, 0)
  const duplicates = [entry(2)]
  attachImdb(duplicates, [data!.episodes[0], data!.episodes[0]])
  assert.deepEqual(duplicates[0].scores, {})
  const conflict = { ...entry(2), imdbId: 'tt1234567' }
  attachImdb([conflict], data!.episodes)
  assert.deepEqual(conflict.scores, {})
})

test('IMDb abandonne le flux refusé dès le premier 403 sans bloquer le repli quotidien', async (t) => {
  configure(t, forGraph)
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return new Response(null, { status: 403 })
  })
  assert.equal(await imdbGraph(id, true), undefined)
  assert.equal(calls, 1)
})

test('IMDb refuse les copies anciennes, les titres différents, les erreurs, les dates inconnues et les redirections', async (t) => {
  configure(t, forGraph)
  let observedAt: string | undefined
  let age = '0',
    idInResponse = id,
    errors: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    assert.equal(options.redirect, 'error')
    return Response.json(
      {
        extensions: { observedAt },
        errors,
        data: { title: { id: idInResponse, ratingsSummary: score } },
      },
      { headers: { age } },
    )
  })
  for (observedAt of [undefined, 'not a date', secondsAgo(300), secondsAgo(-180)])
    assert.equal(await imdbGraph(id, false), undefined)
  observedAt = secondsAgo(1)
  age = '300'
  assert.equal(await imdbGraph(id, false), undefined)
  age = '45'
  idInResponse = 'tt9999999'
  assert.equal(await imdbGraph(id, false), undefined)
  idInResponse = id
  errors = [{ message: 'Error' }]
  assert.equal(await imdbGraph(id, false), undefined)
  errors = []
  const result = await imdbGraph(id, false)
  assert.ok(cacheTime(result?.ratingsSummary)! <= Date.now() - 45000)
  process.env.IMDB_GRAPHQL_URL = 'http://partner.example'
  await assert.rejects(imdbGraph(id, false), /URL/)
})

test('AlloCiné sépare les notes presse et public, vérifie les identifiants et expire chaque note individuellement', async (t) => {
  configure(t, {
    ALLOCINE_FEED_URL: 'https://partner.example/ratings',
    ALLOCINE_FEED_TOKEN: 'test',
    TRAKT_CLIENT_ID: '',
  })
  const data = {
    imdbId: id,
    type: 'series',
    allocineId: 3517,
    audience: { score: 4.2, count: 132, observedAt: secondsAgo(42) },
    press: { score: 3.1, count: 8, observedAt: secondsAgo(135) },
  }
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(url)
    assert.equal(new Headers(options.headers).get('authorization'), 'Bearer test')
    assert.equal(options.redirect, 'error')
    return Response.json(data)
  })
  const ratings = unique(await moreScores(id, true))
  assert.equal(calls[0], 'https://partner.example/ratings?imdbId=tt0903747&type=series')
  assert.deepEqual(
    ratings.map((r) => [r.source, r.raw, r.count]),
    [
      ['AlloCiné', '4.2/5', 132],
      ['AlloCiné presse', '3.1/5', 8],
    ],
  )
  assert.equal(aggregate(ratings), 8.4)
  assert.equal(aggregate([ratings[1]]), null)
  assert.equal(
    currentTitle({ ...sample, ratings }, Date.parse(data.press.observedAt) + maxAgeMs).ratings.length,
    1,
  )
  data.press.observedAt = secondsAgo(302)
  data.audience.score = 5.1
  assert.deepEqual(unique(await moreScores(id, true)), [])
  data.audience.score = 4.2
  data.allocineId = 3518
  assert.deepEqual(unique(await moreScores(id, true)), [])
  data.allocineId = 3517
  assert.deepEqual(unique(await moreScores(id, false)), [])
})

test('Les liens directs ne sont jamais des notes et les fiches françaises ouvrent la bonne catégorie', () => {
  const films = picks.filter((t) => ['series', 'movie'].includes(t.kind))
  assert.equal(Object.keys(allocineIds).length, films.length)
  for (const film of films) {
    const title = { ...film, ratings: [] }
    const links = ratingLinks(title, true)
    assert.equal(links.length, 2)
    assert.ok(links[0].href.endsWith(film.id.split('-')[1] + '/ratings/'))
    assert.match(links[1].href, film.kind === 'series' ? /cserie=\d+\.html$/ : /cfilm=\d+\.html$/)
    assert.equal(ratingLinks(title, false).length, 1)
  }
  assert.equal(ratingLinks({ ...sample, id: 'game-1' }, true).length, 0)
  assert.ok(
    ratingLinks({ ...sample, id: 'movie-tt9999999', name: 'A & B' }, true)[1].href.endsWith(
      'A%20%26%20B',
    ),
  )
  assert.deepEqual(
    ratingLinks(
      { ...sample, ratings: ['IMDb', 'AlloCiné'].map((name) => liveRating({}, name, name, '', 8)!) },
      true,
    ),
    [],
  )
})

test('AlloCiné utilise exclusivement des identifiants locaux non ambigus, même hors sélection', async (t) => {
  const { frenchId } = await import('../server/allocine.ts')
  const { matchIdentifiers } = await import('../scripts/allocine-links.ts')
  const { allocineFeed } = await import('../server/partners.ts')
  configure(t, { ALLOCINE_RATINGS_DIR: '', ALLOCINE_FEED_URL: '' })
  const req = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network forbidden')
  })
  assert.equal(frenchId('movie-tt0109830'), 10568)
  assert.equal(frenchId('series-tt0108778'), 49)
  assert.equal(frenchId('series-tt0109830'), undefined)
  assert.equal(frenchId('movie-tt0109830/'), undefined)
  assert.equal(frenchId('movie-tt010983'), undefined)
  assert.deepEqual(await allocineFeed(id, true), [])
  assert.equal(req.mock.callCount(), 0)
  const rows = [
    ['tt1000000', 1],
    ['tt1000000', 2],
    ['tt1000001', 3],
    ['tt1000002', 3],
    ['tt1000003', 4],
    ['tt1000003', 4],
    ['tt1000004', 0],
  ]
  assert.deepEqual(
    matchIdentifiers(rows.map(([id, n]) => '"' + id + '"\t"' + n + '"').join('\n'), 'movie'),
    ['movie-tt1000003\t4'],
  )
  const links = ratingLinks(
    { ...sample, id: 'movie-tt0109830', allocineId: frenchId('movie-tt0109830') },
    true,
  )
  assert.equal(links[1].href, 'https://www.allocine.fr/film/fichefilm_gen_cfilm=10568.html')
  assert.equal(links[1].search, false)
})

test('AlloCiné local lit le relevé autorisé sans réseau, sans exposer de fichier et sans jamais basculer vers un service payant', async (t) => {
  const { mkdtemp, writeFile, rm, utimes, symlink } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { allocineFeed } = await import('../server/partners.ts')
  const folder = await mkdtemp(join(tmpdir(), 'wp-local-source-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  configure(t, {
    ALLOCINE_RATINGS_DIR: folder,
    ALLOCINE_FEED_URL: 'https://partner.example/ratings',
  })
  const req = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network forbidden')
  })
  const filename = join(folder, 'series-' + id + '.json')
  const record = {
    imdbId: id,
    type: 'series',
    allocineId: 3517,
    audience: { score: 4.4, count: 19, observedAt: secondsAgo(5) },
    press: { score: 3.2, count: 11, observedAt: secondsAgo(325) },
  }
  assert.deepEqual(await allocineFeed(id, true), [])
  await writeFile(filename, JSON.stringify(record))
  const results = await allocineFeed(id, true)
  assert.deepEqual(
    results.map((r) => [r.source, r.value, r.count]),
    [['AlloCiné', 4.4, 19]],
  )
  assert.deepEqual(await allocineFeed('../' + id, true), [])
  assert.deepEqual(await allocineFeed(id, false), [])
  await utimes(filename, new Date(), new Date(Date.now() - 301000))
  assert.deepEqual(await allocineFeed(id, true), [])
  await writeFile(filename, JSON.stringify({ ...record, extra: 'a'.repeat(16500) }))
  assert.deepEqual(await allocineFeed(id, true), [])
  await writeFile(filename, '{')
  assert.deepEqual(await allocineFeed(id, true), [])
  await rm(filename)
  await writeFile(filename + '.other', JSON.stringify(record))
  await symlink(filename + '.other', filename)
  assert.deepEqual(await allocineFeed(id, true), [])
  assert.equal(req.mock.callCount(), 0)
})
