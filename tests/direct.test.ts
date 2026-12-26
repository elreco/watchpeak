import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mappedAnime, kitsuEpisodes, episodeList } from '../server/kitsu.ts'

// Each test file has its own environment. No provider credentials or network needed.
process.env.TMDB_API_KEY = 'test'
process.env.TRAKT_CLIENT_ID = 'test'
const { film, filmSearch } = await import('../server/film.ts')
const { tmdbTitle, tmdbImage } = await import('../server/screen.ts')
const { anime } = await import('../server/other.ts')

test('La recherche joint Trakt et TMDB sur un identifiant exact même en cas d’homonymes', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string, opts: RequestInit) => {
    const u = new URL(address)
    calls.push(u.hostname)
    assert.equal(opts.redirect, 'error')
    assert.equal(u.searchParams.get('query'), 'A & B')
    if (u.hostname === 'api.trakt.tv') {
      assert.equal(u.searchParams.has('api_key'), false)
      return Response.json([
        { movie: { title: 'A & B', ids: { imdb: 'tt0109830', tmdb: 13 } } },
        { movie: { title: 'A & B', ids: { imdb: 'tt1234567', tmdb: 42 } } },
      ])
    }
    assert.equal(new Headers(opts.headers).has('trakt-api-key'), false)
    return Response.json({
      results: [
        { id: 42, title: 'A et B', release_date: '1991-04-04', poster_path: '/cover.jpg' },
        { id: 13, title: 'A et B', release_date: '1994-01-03' },
      ],
    })
  })
  const results = await filmSearch('A & B', false)
  assert.deepEqual(
    results.map((r) => [r.id, r.year]),
    [
      ['movie-tt1234567', '1991'],
      ['movie-tt0109830', '1994'],
    ],
  )
  assert.equal(results[0].poster, 'https://image.tmdb.org/t/p/w342/cover.jpg')
  assert.equal(tmdbImage('//bad.invalid/img.jpg'), undefined)
  assert.deepEqual(calls.sort(), ['api.themoviedb.org', 'api.trakt.tv'])
})

test('Sans Trakt, seuls trois résultats TMDB au plus font une vérification complémentaire', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const u = new URL(address)
    if (u.hostname === 'api.trakt.tv') return new Response(null, { status: 429 })
    if (u.pathname === '/3/search/movie')
      return Response.json({
        results: Array.from({ length: 15 }, (_, i) => ({ id: i + 100, title: 'Test' })),
      })
    calls.push(u.pathname)
    const n = Number(u.pathname.split('/')[3])
    return Response.json({ id: n === 101 ? 103 : n, imdb_id: n === 102 ? 'ttBAD' : 'tt1000000' })
  })
  assert.deepEqual(
    (await filmSearch('Film', false)).map((x) => x.id),
    ['movie-tt1000000'],
  )
  assert.equal(calls.length, 3)
})

test('Une seule requête de détail par plateforme et aucune note de la recherche', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const u = new URL(address)
    calls.push(u.pathname)
    if (u.pathname === '/3/find/tt0109830')
      return Response.json({
        movie_results: [{ id: 13, title: 'Forrest Gump', vote_average: 10, vote_count: 90 }],
      })
    if (u.pathname === '/3/movie/13')
      return Response.json({ id: 13, vote_average: 8.2, vote_count: 9 }, { headers: { Age: '3801' } })
    if (u.pathname === '/movies/tt0109830')
      return Response.json({
        title: 'Forrest Gump',
        year: 1994,
        ids: { imdb: 'tt0109830', slug: 'forrest-gump' },
      })
    if (u.pathname === '/movies/forrest-gump/ratings') return Response.json({ rating: 8.3, votes: 124 })
    throw Error('Route inattendue')
  })
  const m = await film('movie-tt0109830')
  assert.equal(m.name, 'Forrest Gump')
  assert.equal(m.allocineId, 10568)
  assert.deepEqual(
    m.ratings.map((r) => [r.source, r.value]),
    [
      ['TMDB', 8.2],
      ['Trakt', 8.3],
    ],
  )
  assert.equal(calls.length, 4)
  assert.equal(new Set(calls).size, 4)
})

test('La fiche film TMDB vérifie les identifiants externes et les votes en une seule lecture', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const u = new URL(url)
    calls.push(u.pathname + ':' + (u.searchParams.get('append_to_response') ?? ''))
    if (u.pathname.startsWith('/3/find/')) return Response.json({ movie_results: [{ id: 100 }] })
    return Response.json({
      id: 100,
      imdb_id: 'tt7450003',
      external_ids: { imdb_id: 'tt7450003' },
      vote_average: 8.2,
      vote_count: 111,
    })
  })
  const result = await tmdbTitle('tt7450003', false)
  assert.equal(result?.detail?.vote_average, 8.2)
  assert.deepEqual(calls, ['/3/find/tt7450003:', '/3/movie/100:external_ids,credits'])
})

test('Une correspondance TMDB ambiguë ou contraire à l’identifiant IMDb est écartée', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname
    if (path === '/3/find/tt7450001') return Response.json({ movie_results: [{ id: 10 }, { id: 11 }] })
    if (path === '/3/find/tt7450002') return Response.json({ movie_results: [{ id: 10 }] })
    if (path === '/3/find/tt7450004') return Response.json({ movie_results: [{ id: 12 }] })
    if (path === '/3/movie/12')
      return Response.json({ id: 12, imdb_id: 'tt7450004', external_ids: { imdb_id: 'tt7450009' } })
    return Response.json({
      id: 10,
      title: 'Autre',
      imdb_id: 'tt7450999',
      vote_average: 9,
      vote_count: 42,
    })
  })
  for (const id of ['tt7450001', 'tt7450002', 'tt7450004'])
    assert.equal(await tmdbTitle(id, false), undefined)
})

test('Si TVmaze est indisponible, la grille se reconstruit sur les épisodes réels et écarte les doublons', async (t) => {
  const id = 'tt7450010'
  const ep = (number: number) => ({ season: 1, number, title: 'Ep' + number, rating: 7.8, votes: 12 })
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const path = new URL(address).pathname
    if (path === '/shows/' + id)
      return Response.json({ ids: { imdb: id, slug: 'a-show' }, title: 'A show', year: 2020 })
    if (path === '/shows/a-show/seasons')
      return Response.json([{ number: 1, episodes: [ep(4), ep(2), ep(2), ep(1)] }])
    return new Response(null, { status: 503 })
  })
  const show = await film('series-' + id)
  assert.deepEqual(
    show.episodes.map((e) => [e.e, e.name, e.scores]),
    [
      [1, 'Ep1', { Trakt: 7.8 }],
      [4, 'Ep4', { Trakt: 7.8 }],
    ],
  )
})

test('Un échec de TVmaze et de Trakt laisse disponibles les épisodes confirmés par TMDB', async (t) => {
  const id = 'tt7450011'
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const u = new URL(address)
    if (u.pathname === '/3/find/' + id) return Response.json({ tv_results: [{ id: 43 }] })
    if (u.pathname === '/3/tv/43' && u.searchParams.get('append_to_response') === 'external_ids,credits')
      return Response.json({
        id: 43,
        name: 'Émission',
        external_ids: { imdb_id: id },
        seasons: [{ season_number: 1 }],
        vote_average: 7.2,
        vote_count: 19,
      })
    if (u.pathname === '/3/tv/43')
      return Response.json({
        id: 43,
        'season/1': {
          episodes: [
            { season_number: 1, episode_number: 2, name: 'Suite', vote_average: 8, vote_count: 12 },
          ],
        },
      })
    return new Response(null, { status: 503 })
  })
  const show = await film('series-' + id)
  assert.deepEqual(
    show.episodes.map((e) => [e.e, e.scores]),
    [[2, { TMDB: 8 }]],
  )
  assert.equal(show.ratings[0].source, 'TMDB')
})

const match = (id: string) => ({
  type: 'mappings',
  attributes: { externalSite: 'myanimelist/anime', externalId: '22' },
  relationships: { item: { data: { type: 'anime', id } } },
})
const animeItem = {
  type: 'anime',
  id: '72',
  attributes: { canonicalTitle: 'Sample', averageRating: '82.3', status: 'finished', episodeCount: 23 },
}
test('Le connecteur Kitsu rejette les saisons ambiguës et ne suit pas les URL de pagination distantes', async (t) => {
  const payload = { data: [match('72')], included: [{ ...animeItem, id: '36' }, animeItem] }
  assert.equal(mappedAnime(payload, '22')?.id, '72')
  assert.equal(mappedAnime(payload, '23'), undefined)
  assert.equal(mappedAnime({ ...payload, data: [match('72'), match('36')] }, '22'), undefined)
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const u = new URL(address)
    calls.push(u.hostname)
    if (u.hostname === 'graphql.anilist.co')
      return Response.json({ data: { Media: { idMal: 999, averageScore: 100 } } })
    if (u.pathname.endsWith('/mappings')) return Response.json(payload)
    const number = Number(u.searchParams.get('page[offset]')) + 1
    return Response.json({
      meta: { count: 23 },
      links: { next: 'https://example.invalid/' },
      data: [{ type: 'episodes', attributes: { number, canonicalTitle: 'Published ' + number } }],
    })
  })
  const title = await anime('anime-22')
  assert.equal(title.episodes.length, 23)
  assert.equal(title.episodes[20].name, 'Published 21')
  assert.deepEqual(
    title.ratings.map((x) => x.source),
    ['Kitsu'],
  )
  assert.deepEqual(calls.sort(), ['graphql.anilist.co', 'kitsu.app', 'kitsu.app', 'kitsu.app'])
  assert.ok(title.episodes.every((e) => Object.keys(e.scores).length === 0))
})

test('Une série longue reste bornée aux épisodes publiés et à six requêtes sans note synthétique', async (t) => {
  const calls: number[] = []
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const offset = Number(new URL(address).searchParams.get('page[offset]'))
    calls.push(offset)
    return Response.json({
      meta: { count: 1421 },
      data: [1, 2, 3].map((n) => ({
        type: 'episodes',
        attributes: { number: offset + n, canonicalTitle: 'Ep', airdate: n === 2 ? '2099-12-30' : null },
      })),
    })
  })
  const rows = await kitsuEpisodes('901', 1161)
  assert.equal(calls.length, 6)
  assert.equal(Math.max(...calls), 1160)
  assert.ok(rows.every((e) => e.e <= 1161 && !e.date))
  assert.equal(episodeList(rows, 1161).length, 1161)
  assert.ok(episodeList(rows, 1161).every((e) => Object.keys(e.scores).length === 0))
})

test('Aucun relais de notes ou de catalogue dans les connecteurs et visuels livrés', () => {
  for (const file of [
    'server/film.ts',
    'server/other.ts',
    'server/ratings.ts',
    'server/kitsu.ts',
    'server/partners.ts',
    'server/screen.ts',
    'shared/picks.ts',
    'server/selection.json',
    'server/seo.ts',
    '.env.example',
  ]) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /maviapi|mavi_api_key|jikan\.moe|cinemeta|metahub\.space|mdblist\.com|omdbapi|www\.wikidata\.org|watchpeak_data_url/i,
      file,
    )
  }
})

test('Si AniList ne répond plus, Kitsu recherche en une requête et exige un seul identifiant MAL par titre', async (t) => {
  const { animeSearch } = await import('../server/other.ts')
  const row = (id: string, nsfw: boolean, refs: string[]) => ({
    type: 'anime',
    id,
    attributes: { canonicalTitle: 'Sample', nsfw },
    relationships: { mappings: { data: refs.map((id) => ({ type: 'mappings', id })) } },
  })
  const map = (id: string, externalId: string) => ({
    id,
    type: 'mappings',
    attributes: { externalId, externalSite: 'myanimelist/anime' },
  })
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const u = new URL(address)
    calls.push(u.hostname)
    if (u.hostname === 'graphql.anilist.co') return new Response(null, { status: 429 })
    assert.equal(u.searchParams.get('filter[text]'), 'A & B')
    return Response.json({
      data: [row('14', false, ['4']), row('15', false, ['4', '5']), row('16', true, ['5'])],
      included: [map('4', '16498'), map('5', '15')],
    })
  })
  const results = await animeSearch('A & B')
  assert.deepEqual(
    results.map((x) => x.id),
    ['anime-16498'],
  )
  assert.deepEqual(calls, ['graphql.anilist.co', 'kitsu.app'])
})

test('Le catalogue local répond sans API, ne mélange pas les remakes et ne contient aucune note', async (t) => {
  const { localMovie, localMovies } = await import('../server/movie-index.ts')
  const { frenchId } = await import('../server/allocine.ts')
  t.mock.method(globalThis, 'fetch', async () => {
    throw Error('offline')
  })
  const cards = await filmSearch('Forrest Gump', false)
  const hit = cards[0]
  assert.deepEqual(hit, { id: 'movie-tt0109830', year: '1994', name: 'Forrest Gump', kind: 'movie' })
  assert.equal(localMovies('A bout de souffle')[0].name, 'À bout de souffle')
  assert.equal(localMovies('tt0133093')[0].name, 'The Matrix')
  assert.ok(localMovies('Titanic').some((t) => t.year === '1997' && t.id === 'movie-tt0120338'))
  assert.equal(localMovie('../tt0109830'), undefined)
  assert.equal(frenchId(hit.id), 10568)
  const title = await film('movie-tt0133093')
  assert.equal(title.allocineId, 19776)
  assert.equal(title.name, 'The Matrix')
  assert.deepEqual(title.ratings, [])
})
