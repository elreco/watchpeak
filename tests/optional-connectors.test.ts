import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rawgBudget } from '../server/rawg-budget.ts'
import { aggregate } from '../shared/model.ts'
import { moreGameScores, unique } from '../server/ratings.ts'
import { anime } from '../server/other.ts'

// Each test file runs in its own process. Only these placeholders reach the fetch mocks.
const home = mkdtempSync(join(tmpdir(), 'wp-games-'))
process.env.HOME = home
after(() => rmSync(home, { recursive: true, force: true }))
process.env.IGDB_CLIENT_ID = 'demo'
process.env.IGDB_CLIENT_SECRET = 'fixture'
process.env.RAWG_KEY = 'demo'
process.env.MAL_CLIENT_ID = 'demo'
const match = {
  uid: '1245620',
  external_game_source: 1,
  game: {
    url: 'https://www.igdb.com/games/elden-ring',
    rating: 90,
    rating_count: 70,
    aggregated_rating: 95,
    aggregated_rating_count: 14,
  },
}
const game = { slug: 'elden-ring', rating: 4, ratings_count: 123 }
const grant = () => Response.json({ access_token: 'fixture-token', expires_in: 3600 })

test('Le budget RAWG survit au redémarrage et ne se recharge qu’au jour UTC suivant', () => {
  const path = join(home, 'daily.sqlite')
  const day = new Date('2026-01-31T23:59:59Z')
  const budget = rawgBudget(path)
  for (let i = 0; i < 599; i++) assert.equal(budget.take(day), true)
  budget.close()
  const reopened = rawgBudget(path)
  assert.equal(reopened.take(day), true)
  assert.equal(reopened.take(day), false)
  assert.equal(reopened.take(new Date('2026-02-01T00:00:00Z')), true)
  assert.equal(reopened.take(day), false)
  reopened.close()
})

test('Un seul jeton Twitch, un seul vote public IGDB, un lien RAWG sans clé', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    const url = new URL(address)
    calls.push(url.hostname)
    assert.equal(init.redirect, 'error')
    if (url.hostname === 'id.twitch.tv') {
      assert.equal((init.body as URLSearchParams).get('grant_type'), 'client_credentials')
      return grant()
    }
    if (url.hostname === 'api.rawg.io') {
      assert.equal(url.pathname, '/api/games/elden-ring')
      assert.equal(url.searchParams.get('key'), 'demo')
      return Response.json(game)
    }
    assert.equal(url.hostname, 'api.igdb.com')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer fixture-token')
    assert.doesNotMatch(String(init.body), /aggregated_rating/)
    assert.match(String(init.body), /external_game_source = 1 & uid = "1245620"; limit 2;/)
    return Response.json([match])
  })
  const results = await Promise.all([moreGameScores(match.uid), moreGameScores(match.uid)])
  assert.equal(calls.filter((s) => s === 'id.twitch.tv').length, 1)
  for (const rows of results) {
    const ratings = unique(rows)
    assert.deepEqual(
      ratings.map((r) => [r.source, r.value, r.count]),
      [
        ['IGDB', 9, 70],
        ['RAWG', 8, 123],
      ],
    )
    assert.equal(aggregate(ratings), 8.5)
    assert.ok(!ratings.some((r) => r.source.includes('presse')))
    assert.doesNotMatch(JSON.stringify(rows), /fixture|demo|\?key=/)
  }
})

test('Les jeux gardent les moyennes datées avec des votes et une édition vérifiée', async (t) => {
  let igdb: unknown[] = []
  let rawg: unknown
  let age = '10'
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const host = new URL(address).hostname
    if (host === 'id.twitch.tv') return grant()
    return Response.json(host === 'api.rawg.io' ? rawg : igdb, { headers: { Age: age } })
  })
  const get = async () => unique(await moreGameScores(match.uid))
  rawg = { ...game, slug: 'elden-ring-dlc' }
  for (const rows of [
    [match, match],
    [{ ...match, uid: '123' }],
    [{ ...match, external_game_source: 2 }],
  ]) {
    igdb = rows
    assert.deepEqual(await get(), [])
  }
  igdb = [{ ...match, game: { ...match.game, rating_count: 0, aggregated_rating_count: undefined } }]
  rawg = { ...game, ratings_count: 0 }
  assert.deepEqual(await get(), [])
  igdb = [match]
  rawg = game
  age = '3601'
  assert.deepEqual(
    (await get()).map((r) => r.source),
    ['IGDB', 'RAWG'],
  )
})

test('IGDB remplace une seule fois un jeton révoqué et conserve la date de la réponse', async (t) => {
  const tokens: (string | null)[] = []
  let grants = 0
  t.mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    const host = new URL(address).hostname
    if (host === 'id.twitch.tv') {
      grants++
      return Response.json({ access_token: 'fresh-' + grants, expires_in: 3600 })
    }
    if (host !== 'api.igdb.com') return new Response(null, { status: 503 })
    const auth = new Headers(init.headers).get('authorization')
    tokens.push(auth)
    if (tokens.length === 1) return new Response(null, { status: 401 })
    return Response.json([match], { headers: { Age: '42' } })
  })
  const ratings = unique(await moreGameScores(match.uid))
  assert.equal(tokens.length, 2)
  assert.notEqual(tokens[0], tokens[1])
  assert.equal(tokens[1], 'Bearer fresh-' + grants)
  assert.deepEqual(
    ratings.map((r) => r.source),
    ['IGDB'],
  )
  assert.ok(ratings.every((r) => r.cacheAt && r.cacheAt <= Date.now() - 42000))
  assert.doesNotMatch(JSON.stringify(ratings), /fresh-|fixture/)
})

test('IGDB respecte quatre départs par seconde pour huit jeux et ne réessaie pas un refus', async (t) => {
  const started: number[] = []
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    if (new URL(address).hostname === 'id.twitch.tv') return grant()
    started.push(performance.now())
    return new Response(null, { status: 403 })
  })
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => moreGameScores(String(5000 + i))),
  )
  assert.equal(started.length, 8)
  for (let i = 4; i < started.length; i++) assert.ok(started[i] - started[i - 4] >= 1000)
  assert.deepEqual(unique(results.flat()), [])
})

test('Seule la réponse MyAnimeList correspondant à la bonne édition et avec des votes est retenue', async (t) => {
  let id = 22,
    count = 3,
    mean: unknown = 8.31
  t.mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    const url = new URL(address)
    const client = new Headers(init.headers).get('X-MAL-Client-ID')
    if (url.hostname === 'graphql.anilist.co') {
      assert.equal(client, null)
      return Response.json({
        data: { Media: { id: 123, idMal: 22, title: { english: 'Anime' }, format: 'MOVIE' } },
      })
    }
    if (url.hostname !== 'api.myanimelist.net') return new Response(null, { status: 503 })
    assert.equal(url.pathname, '/v2/anime/22')
    assert.equal(client, 'demo')
    assert.equal(init.redirect, 'error')
    return Response.json({ id, mean, num_scoring_users: count })
  })
  const scores = async () => (await anime('anime-22')).ratings.map((r) => [r.source, r.raw, r.count])
  assert.deepEqual(await scores(), [['MyAnimeList', '8.31/10', 3]])
  id = 23
  assert.deepEqual(await scores(), [])
  id = 22
  count = 0
  assert.deepEqual(await scores(), [])
  count = 1
  for (mean of [false, true, '8', 0, 10.1, null]) assert.deepEqual(await scores(), [])
})

test('MyAnimeList peut fournir seul la fiche, sans inventer un titre manquant', async (t) => {
  let title = 'Série test'
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    if (new URL(address).hostname !== 'api.myanimelist.net') return new Response(null, { status: 503 })
    return Response.json({ id: 22, title, media_type: 'movie', mean: 9.1, num_scoring_users: 110 })
  })
  const film = await anime('anime-22')
  assert.equal(film.name, title)
  assert.equal(film.ratings[0].source, 'MyAnimeList')
  assert.equal(film.ratings[0].value, 9.1)
  title = ' '
  await assert.rejects(anime('anime-22'), /Animé indisponible/)
})
