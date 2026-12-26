import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shareModel } from '../shared/shareData.ts'
import { openObservations } from '../server/observations.ts'
import { game } from '../server/other.ts'
import { steamMetacriticSlug, pcUserScore } from '../server/metacritic.ts'
import { audienceData } from '../shared/audience.ts'
import { audienceInput } from '../server/audience.ts'
import { currentTitle, mergeObservations } from '../shared/freshness.ts'
import { metacriticUrl, ratingLinks } from '../shared/providerLinks.ts'
import { columnAverage, comparisonRows } from '../shared/compare.ts'

const slug = 'sample-game'
const url = 'https://www.metacritic.com/game/sample-game/user-reviews/?platform=pc'
const oldUrl = 'https://www.metacritic.com/game/pc/sample-game?ftag=ref'
const steam = { type: 'game', name: 'Sample Game', metacritic: { score: 94, url: oldUrl } }
const row = {
  url: 0,
  max: 1,
  score: 2,
  reviewCount: 3,
  positiveCount: 4,
  neutralCount: 5,
  negativeCount: 6,
}
function page(score = 7.6, count = 120, extra: unknown[] = []) {
  const values = [
    '/game/sample-game/user-reviews/?platform=pc',
    10,
    score,
    count,
    90,
    10,
    20,
    100,
    94,
    { ...row, max: 7, score: 8 },
    row,
    ...extra,
  ]
  return `<link rel="canonical" href="${url}">
    <div data-testid="score-card-overview"><div aria-label="User score ${score} out of 10"></div></div>
    Showing 35 User Reviews
    <script type="application/json" id="__NUXT_DATA__">${JSON.stringify(values)}</script>`
}

test('Metacritic reconnaît la référence Steam du jeu et reconstruit uniquement un lien PC', () => {
  assert.equal(steamMetacriticSlug(steam), slug)
  assert.equal(metacriticUrl(slug), url)
  assert.equal(steamMetacriticSlug({ ...steam, type: 'dlc' }), undefined)
  assert.equal(steamMetacriticSlug({ type: 'game', metacritic: {} }), undefined)
  const read = (url: string) => steamMetacriticSlug({ type: 'game', metacritic: { url } })
  assert.equal(read('https://metacritic.com/game/sample-game/?platform=pc'), slug)
  for (const bad of [
    'https://www.metacritic.com.attacker.invalid/game/pc/sample-game',
    'https://www.metacritic.com@attacker.invalid/game/pc/sample-game',
    'https://www.metacritic.com/game/playstation-5/sample-game',
    'https://www.metacritic.com/game/pc/../sample-game',
    'https://www.metacritic.com/game/pc/bad%2Fpath',
    oldUrl + '&platform=pc&platform=ps5',
    url,
  ])
    assert.equal(read(bad), undefined)
})

test('Seul le total des notes des joueurs PC est retenu, y compris si la moyenne vaut zéro', () => {
  assert.deepEqual(pcUserScore(page(), slug), { score: 7.6, count: 120, url })
  assert.equal(pcUserScore(page().replace('?platform=pc"', '"'), slug)?.score, 7.6)
  assert.equal(pcUserScore(page(0).replace(',90,10,20,', ',0,0,120,'), slug)?.score, 0)
  for (const html of [
    page().replaceAll('platform=pc', 'platform=ps5'),
    page().replace('sample-game', 'other-game'),
    page().replace('User score 7.6', 'User score 8.5'),
    page().replace('User score 7.6', 'User score tbd'),
    page().replace('7.6,120', 'null,120'),
    page().replace(',90,10,20,', ',110,-10,20,'),
    page().replace('user-reviews/?platform=pc",10', 'user-reviews/?platform=ps5",10'),
    page(7.6, 0),
    page(7.6, 121),
    page(11),
    page(7.6, 120, [row]),
    page().replaceAll('"url":0', '"url":-1'),
    page().replace('</script>', '!!!</script>'),
    page() + page(),
  ])
    assert.equal(pcUserScore(html, slug), undefined)
})

test('Jeu, comparatif et API partagent une seule observation PC sans prendre le Metascore Steam', async (t) => {
  delete process.env.IGDB_CLIENT_ID
  delete process.env.RAWG_KEY
  delete process.env.METACRITIC_DIRECT
  const requests: string[] = []
  const date = new Date(Date.now() - 120_000).toUTCString()
  t.mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    if (address.startsWith('https://store.steampowered.com/'))
      return Response.json({ 123: { data: steam } })
    if (address.startsWith('https://api.steampowered.com/'))
      return Response.json({ response: { query_summary: { total_positive: 90, total_reviews: 100 } } })
    requests.push(address)
    assert.equal(init.redirect, 'error')
    return new Response(page(), { headers: { 'Content-Type': 'text/html', Date: date } })
  })
  const id = 'game-123'
  const linkOnly = await game(id)
  assert.deepEqual(ratingLinks(linkOnly, false), [{ source: 'Metacritic', href: url, search: false }])
  assert.equal(audienceData(linkOnly, []).average, null)
  assert.deepEqual(requests, [])
  process.env.METACRITIC_DIRECT = '1'
  const [a, b] = await Promise.all([game(id), game(id)])
  assert.deepEqual(requests, [url])
  const title = currentTitle(a, Date.now())
  const rating = title.ratings.find((x) => x.source === 'Metacritic')!
  assert.equal(rating.cacheAt, Date.parse(date))
  assert.deepEqual(ratingLinks(title, true), [])
  const query = audienceInput.parse({ id, source: 'Metacritic' })
  const result = audienceData(title, [], query)
  assert.equal(result.average, 7.6)
  assert.deepEqual(
    result.ratings.map((r) => [r.source, r.raw, r.votes, r.url]),
    [['Metacritic', '7.6/10', 120, url]],
  )
  assert.equal(audienceData(title, [], query, ['Steam']).average, null)
  assert.equal(audienceData({ ...title, kind: 'movie' }, [], query).average, null)
  assert.equal(columnAverage(comparisonRows([a, b], true), 0), 7.6)
  const share = shareModel(title, '?source=Metacritic', 'fr', true)
  assert.equal(share.score, 7.6)
  assert.deepEqual(
    share.sources.map((s) => s.label),
    ['Metacritic PC'],
  )
  const store = openObservations()
  try {
    store.update(title)
    assert.equal(
      store.read(id)?.ratings.some((r) => r.source === 'Metacritic'),
      true,
    )
    delete process.env.METACRITIC_DIRECT
    assert.deepEqual(
      store.read(id)?.ratings.map((r) => r.source),
      ['Steam'],
    )
  } finally {
    store.close()
  }
  const missing = { ...linkOnly, fetchedAt: new Date().toISOString() }
  assert.equal(audienceData(mergeObservations(a, missing), []).average, 7.6)
  const changed = mergeObservations(a, { ...missing, metacriticSlug: 'different-game' })
  assert.equal(audienceData(changed, []).average, null)
  for (const corrupt of [{ cacheAt: undefined }, { url: oldUrl }, { value: 94 }, { count: 0 }])
    assert.equal(
      currentTitle({ ...a, ratings: [{ ...rating, ...corrupt }] }, Date.now()).ratings.length,
      0,
    )
})
