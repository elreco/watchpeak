import test from 'node:test'
import assert from 'node:assert/strict'
import { selection } from '../server/catalog.ts'
import { summary, editorial } from '../server/directory.ts'
import {
  fresh,
  maxAgeMs,
  currentTitle,
  withoutScores,
  maxProviderAgeMs,
  episodeCacheTimes,
  scoreDeadline,
} from '../shared/freshness.ts'
import { liveRating, rating } from '../server/ratings.ts'
import { aggregate, type Title } from '../shared/model.ts'
import { agedResponse, dated, liveJson } from '../server/network.ts'
import { matchSeasonRows, normalizeSeasons } from '../server/episodes.ts'
import { ordered } from '../shared/pages.ts'
import { language, languages, locales, localURL, translator } from '../shared/locale.ts'
import messages from '../shared/messages.json' with { type: 'json' }
import { pageHead } from '../server/seo.ts'
import { htmlPage, resolvePage } from '../server/html.ts'
import { shareSVG } from '../server/share.ts'
import { scope } from '../shared/share.ts'
import { readFileSync } from 'node:fs'
import { returnPathAfterLogin } from '../shared/auth.ts'

test('Le retour de connexion conserve les filtres et refuse les autres destinations', () => {
  const path = '/titre/series-tt0903747?season=4&source=TMDB&axes=seasons&lang=de'
  assert.equal(returnPathAfterLogin(path + '&code=temporary#fragment'), path)
  assert.equal(returnPathAfterLogin('/classements/films?lang=es'), '/classements/films?lang=es')
  assert.equal(returnPathAfterLogin('/?lang=pt'), '/?lang=pt')
  for (const bad of [
    null,
    '/auth/callback',
    '//example.org',
    '/\\example.org',
    'https://example.org',
    '/titre/invalide',
    '/api/../',
  ]) {
    assert.equal(returnPathAfterLogin(bad), '/')
  }
})

const now = Date.now()
const title: Title = {
  ...selection()[0],
  cached: false,
  fetchedAt: new Date(now).toISOString(),
  ratings: [rating('TVmaze', 'TVmaze', 'https://www.tvmaze.com', 8)!],
  episodes: [
    {
      s: 1,
      e: 1,
      name: 'First',
      image: 'art',
      tvmazeUrl: 'https://www.tvmaze.com/episodes/1',
      scores: { TVmaze: 8 },
      imdbVotes: 4,
    },
    { s: 1, e: 3, name: 'Third', scores: { TVmaze: 9 }, tvmazeUrl: 'https://www.tvmaze.com/episodes/3' },
    { s: 2, e: 1, name: 'S2', scores: { TVmaze: 7 }, tvmazeUrl: 'https://www.tvmaze.com/episodes/4' },
  ],
}
test('Aucune note des archives, même avec une date récente', () => {
  const embedded = JSON.parse(readFileSync('server/selection.json', 'utf-8')) as Title[]
  for (const t of embedded) {
    assert.deepEqual(t.ratings, [])
    assert.ok(t.episodes.every((p) => !Object.keys(p.scores).length && !p.imdbVotes))
  }
  assert.ok(Object.values(editorial.items).every((item) => !('peak' in item)))
  const sanitized = withoutScores(title)
  assert.equal(sanitized.episodes[0].name, 'First')
  assert.equal(sanitized.episodes[0].image, 'art')
  assert.equal(sanitized.episodes[0].imdbVotes, undefined)
  assert.deepEqual(currentTitle({ ...title, cached: true }, now).ratings, [])
  assert.equal(title.ratings.length, 1)
})
test('Les votes, badges et pics expirent ensemble après cinq minutes', () => {
  const short = summary(title)
  assert.equal(short.peak?.episode, 3)
  assert.equal(short.peak?.count, 3)
  assert.equal(currentTitle(short, now + maxAgeMs - 1).ratings.length, 1)
  assert.equal(currentTitle(short, now + maxAgeMs).peak, undefined)
  assert.equal(currentTitle(short, now + maxAgeMs).ratings.length, 0)
  assert.deepEqual(
    currentTitle(title, now + maxAgeMs).episodes.map((e) => e.scores),
    [{}, {}, {}],
  )
  assert.equal(fresh('inconnu'), false)
  assert.equal(fresh(new Date(now + 7200000).toISOString(), now), false)
  assert.equal(agedResponse(new Headers({ age: '3600' })), true)
  assert.equal(agedResponse(new Headers({ age: '3599' })), false)
  assert.equal(agedResponse(new Headers()), false)
  assert.equal(agedResponse(new Headers({ age: 'unknown' })), true)
})
test('Chaque cache amont expire indépendamment pour le titre, les épisodes et le meilleur épisode', () => {
  const edge = now - maxProviderAgeMs + 1000
  const payload = dated(
    [{ number: 1, episodes: [{ season: 1, number: 1, rating: 9, votes: 22 }] }],
    edge,
  )
  const t = structuredClone(title)
  t.ratings.push(liveRating(payload, 'Trakt', 'Trakt', '', 8.4)!)
  matchSeasonRows(t.episodes, normalizeSeasons(payload), 'Trakt')
  t.episodes[1].cacheAt = { TVmaze: edge }
  assert.equal(t.ratings[1].cacheAt, edge)
  assert.equal(t.episodes[0].scores.Trakt, 9)
  assert.deepEqual(episodeCacheTimes(t), [
    ['TVmaze', undefined],
    ['Trakt', edge],
  ])
  assert.equal(currentTitle(t, now + 999).ratings.length, 2)
  assert.equal(scoreDeadline(t), now + 1000)
  const result = currentTitle(t, now + 1000)
  assert.deepEqual(
    result.ratings.map((r) => r.source),
    ['TVmaze'],
  )
  assert.deepEqual(
    result.episodes.map((ep) => ep.scores),
    [{ TVmaze: 8 }, {}, { TVmaze: 7 }],
  )
  assert.equal(currentTitle(summary(t), now + 1000).peak, undefined)
  assert.equal(summary(result).peak?.score, 8)
  assert.ok(t.episodes[0].scores.Trakt)
})
test('L’âge HTTP est conservé sans modifier la réponse et les notes trop anciennes sont refusées', async (t) => {
  let age: string | undefined = '965'
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ value: 8 }, { headers: age ? { age } : {} }),
  )
  const before = Date.now()
  const payload = await liveJson('https://example.com')
  const score = liveRating(payload, 'TMDB', 'TMDB', '', payload.value)!
  assert.deepEqual(payload, { value: 8 })
  assert.ok(score.cacheAt && score.cacheAt >= before - 965000 && score.cacheAt <= Date.now() - 965000)
  age = '3600'
  await assert.rejects(liveJson('https://example.com'), /expirée/)
  age = undefined
  assert.equal(
    liveRating(await liveJson('https://example.com'), 'TVmaze', 'TVmaze', '', 8)?.cacheAt,
    undefined,
  )
})
test('Classement Steam indépendant de la moyenne sur 10', () => {
  const games = [65, 90].map((score) => ({
    ...title,
    kind: 'game' as const,
    id: 'game-' + score,
    ratings: [rating('Steam', 'Steam', '', score, 100, 55, true)!],
  }))
  assert.equal(ordered(games, 'game')[0].id, 'game-90')
  assert.equal(aggregate(games[0].ratings), null)
})
test('Les six langues sont complètes, isolées côté serveur et reliées par hreflang', async () => {
  const root = 'https://www.watchpeak.app'
  assert.equal(language('__proto__'), 'fr')
  assert.equal(language('fr<script>'), 'fr')
  for (const [key, row] of Object.entries(messages))
    assert.ok(row.length === locales.length - 1 && row.every((s) => s.trim().length), key)
  await Promise.all(
    locales.map(async (code) => {
      const tr = translator(code)
      const p = await resolvePage('/methode', root, new URLSearchParams({ lang: code }))
      const html = htmlPage(
        '<html lang="fr"><!--page-head--><!--app-shell--><!--page-data--></html>',
        p,
        '',
      )
      assert.ok(html.includes('lang="' + languages[code].tag + '"'))
      assert.ok(html.includes('rel="canonical" href="' + root + localURL('/methode', code) + '"'))
      assert.equal((html.match(/hreflang=/g) ?? []).length, locales.length + 1)
      assert.ok(html.includes(tr('Sources et méthode')) || code === 'fr')
      assert.ok(readFileSync('public/flags/' + languages[code].flag + '.svg', 'utf-8').includes('<svg'))
      assert.equal(localURL('/auth/callback', code), '/auth/callback')
    }),
  )
})
test('Grille transposée et partage localisé, sans paramètre de session', () => {
  const params = new URLSearchParams('lang=de&source=TVmaze&axes=seasons&token_hash=secret')
  const selected = scope(params, title)
  assert.equal(selected.query, '?source=TVmaze&axes=seasons')
  assert.equal(scope(new URLSearchParams('axes=bad'), title).query, '')
  const svg = shareSVG(title, params)
  assert.match(svg, />E3</)
  assert.doesNotMatch(svg, /secret|Moyenne des épisodes/)
  const head = pageHead({
    path: '/titre/' + title.id,
    status: 200,
    origin: 'https://www.watchpeak.app',
    selection: [],
    title,
    config: null,
    query: selected.query,
    locale: 'de',
  })
  assert.ok(head.includes('source=TVmaze&amp;axes=seasons&amp;lang=de'))
  assert.match(head, /Folgen- und Staffelbewertungen/)
})

test('La date HTTP la plus ancienne prévaut, même si le proxy efface ou réinitialise Age', async (t) => {
  const { detailCacheMs, detailRefreshMs, refreshMs } = await import('../shared/freshness.ts')
  assert.ok(detailCacheMs < detailRefreshMs)
  assert.equal(detailRefreshMs, 60000)
  assert.equal(refreshMs, 120000)
  const old = new Date(Date.now() - maxProviderAgeMs - 60000).toUTCString()
  assert.equal(agedResponse(new Headers({ date: old })), true)
  assert.equal(agedResponse(new Headers({ age: '0', date: old })), true)
  const date = new Date(Date.now() - 120000).toUTCString()
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ rating: 8 }, { headers: { date, age: '5' } }),
  )
  const row = await liveJson('https://example.com')
  assert.equal(liveRating(row, 'Trakt', 'Trakt', '', 8)?.cacheAt, Date.parse(date))
})
