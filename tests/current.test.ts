import test from 'node:test'
import assert from 'node:assert/strict'
import { selection } from '../server/catalog.ts'
import { summary, editorial } from '../server/directory.ts'
import { validObservation, currentTitle, withoutScores, episodeCacheTimes } from '../shared/freshness.ts'
import { liveRating, rating } from '../server/ratings.ts'
import { aggregate, type Title } from '../shared/model.ts'
import { shouldRecheck, dated, liveJson } from '../server/network.ts'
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
  const path = '/title/series-tt0903747?season=4&source=TMDB&axes=seasons&lang=de'
  assert.equal(returnPathAfterLogin(path + '&code=temporary#fragment'), path)
  assert.equal(returnPathAfterLogin('/rankings/movies?lang=es'), '/rankings/movies?lang=es')
  assert.equal(returnPathAfterLogin('/?lang=pt'), '/?lang=pt')
  for (const bad of [
    null,
    '/auth/callback',
    '//example.org',
    '/\\example.org',
    'https://example.org',
    '/title/invalide',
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
test('Les notes et pics vérifiés restent valides quel que soit leur âge', () => {
  const short = summary(title)
  const later = now + 90 * 86400000
  assert.equal(currentTitle(short, later).peak?.episode, 3)
  assert.equal(currentTitle(short, later).ratings.length, 1)
  assert.equal(currentTitle(title, later), title)
  assert.equal(validObservation('inconnu'), false)
  assert.equal(validObservation(new Date(now + 7200000).toISOString(), now), false)
})
test('Les heures de collecte restent internes et les sources lentes restent visibles', () => {
  const edge = now - 7 * 86400000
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
  const result = currentTitle(t, now + 30 * 86400000)
  assert.deepEqual(
    result.ratings.map((r) => r.source),
    ['TVmaze', 'Trakt'],
  )
  assert.deepEqual(
    result.episodes.map((ep) => ep.scores),
    [{ TVmaze: 8, Trakt: 9 }, { TVmaze: 9 }, { TVmaze: 7 }],
  )
  assert.equal(summary(result).peak?.score, 9)
  assert.equal(shouldRecheck(payload), true)
})
test('L’âge HTTP sert à relancer une source, sans jamais invalider sa note', async (t) => {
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
  assert.ok(shouldRecheck(await liveJson('https://example.com')))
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
      const p = await resolvePage('/methodology', root, new URLSearchParams({ lang: code }))
      const html = htmlPage(
        '<html lang="fr"><!--page-head--><!--app-shell--><!--page-data--></html>',
        p,
        '',
      )
      assert.ok(html.includes('lang="' + languages[code].tag + '"'))
      assert.ok(html.includes('rel="canonical" href="' + root + localURL('/methodology', code) + '"'))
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
    path: '/title/' + title.id,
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
  const old = new Date(Date.now() - 3660000).toUTCString()
  for (const headers of [new Headers({ date: old }), new Headers({ date: old, age: '0' })]) {
    const mock = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ rating: 8 }, { headers }),
    )
    const previous = await liveJson('https://example.com')
    assert.ok(shouldRecheck(previous))
    assert.equal(liveRating(previous, 'Trakt', 'Trakt', '', 8)?.cacheAt, Date.parse(old))
    mock.mock.restore()
  }
  const date = new Date(Date.now() - 120000).toUTCString()
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ rating: 8 }, { headers: { date, age: '5' } }),
  )
  const row = await liveJson('https://example.com')
  assert.equal(liveRating(row, 'Trakt', 'Trakt', '', 8)?.cacheAt, Date.parse(date))
})
