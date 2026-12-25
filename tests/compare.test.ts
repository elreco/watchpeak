import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolvePage } from '../server/html.ts'
import { pageHead } from '../server/seo.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import {
  columnAverage,
  comparisonIds,
  comparisonPath,
  comparisonRows,
  comparisonState,
  leadingIndex,
  orderByRating,
} from '../shared/compare.ts'
import { type Rating, type Title, home } from '../shared/model.ts'
import { isList } from '../shared/studio.ts'

const ids = [home, 'tv-82', 'movie-tt0816692', 'game-1245620', 'anime-1']
const parse = (query: string) => comparisonState(new URLSearchParams(query))
const rating = (source: string, value: number, positive = false): Rating => ({
  source,
  via: source,
  value,
  raw: positive ? value * 10 + ' %' : value + '/10',
  url: '',
  positive,
})
function title(...ratings: Rating[]): Title {
  return {
    id: home,
    kind: 'series',
    name: 'Test',
    year: '2021',
    genres: [],
    episodes: [],
    ratings,
    fetchedAt: new Date().toISOString(),
  }
}

test('Comparateur · un partage conserve les cinq colonnes, la langue et le filtre après connexion et rendu serveur', async () => {
  const params = new URLSearchParams({
    ids: ids.join(','),
    view: 'seasons',
    source: 'Watch Peak',
    common: '1',
    lang: 'de',
  })
  const initial = comparisonState(params)
  assert.deepEqual(initial, { ids, seasons: true, source: 'Watch Peak', common: false })
  const canonical = comparisonPath(initial)
  assert.equal(canonical, '/compare?ids=' + ids.join(',') + '&view=seasons&source=Watch%20Peak')
  const page = await resolvePage('/compare', 'https://watchpeak.example', params)
  assert.equal(page.locale, 'de')
  assert.deepEqual(parse(page.query), initial)
  const head = pageHead(page)
  assert.ok(
    head.includes(
      'property="og:url" content="' +
        page.origin +
        (canonical + '&lang=de').replaceAll('&', '&amp;') +
        '"',
    ),
  )
  assert.ok(head.includes('rel="canonical" href="' + page.origin + '/compare?lang=de"'))
  assert.equal(
    returnPathAfterLogin('/compare?' + params + '&token=secret#anything'),
    canonical + '&lang=de',
  )
})

test('Comparateur · les liens gardent de deux à cinq titres distincts et les seules options valides', () => {
  const dirty = ['https://example.org', home, home, '../', ...ids, 'anime-123']
  const result = comparisonIds(new URLSearchParams({ ids: dirty.join(',') }))
  assert.deepEqual(result, ids)
  assert.ok(isList(result))
  assert.ok(!isList(dirty))
  assert.ok(isList(comparisonIds(new URLSearchParams('ids=game-1,game-1'))))
  assert.ok(isList(comparisonIds(new URLSearchParams('ids='))))
  const pair = parse('ids=game-1,movie-tt0816692&view=seasons&source=IMDb&common=1')
  assert.equal(comparisonPath(pair), '/compare?left=game-1&right=movie-tt0816692&common=1')
  assert.deepEqual(parse(comparisonPath(pair).split('?')[1]), pair)
  assert.equal(parse('ids=tv-1,anime-2,tv-3&view=seasons&source=IGDB+presse').source, undefined)
  assert.equal(parse('ids=tv-1,anime-2,tv-3&view=seasons&source=IMDb').source, 'IMDb')
})

test('Comparateur · les sources communes recalculent chaque moyenne avec les seules notes présentes partout', () => {
  const titles = [
    title(rating('IMDb', 9), rating('AlloCiné', 6), rating('AlloCiné presse', 3)),
    title(rating('IMDb', 8), rating('Watch Peak', 10)),
    title(rating('IMDb', 7), rating('AlloCiné', 5), rating('Watch Peak', 9)),
  ]
  const all = comparisonRows(titles)
  assert.equal(all[0].name, 'Watch Peak')
  assert.deepEqual(
    all.map((r) => r.name),
    ['Watch Peak', 'IMDb', 'AlloCiné'],
  )
  assert.deepEqual(
    titles.map((_, i) => columnAverage(all, i)),
    [7.5, 9, 7],
  )
  const common = comparisonRows(titles, true)
  assert.deepEqual(
    common.map((r) => r.name),
    ['IMDb'],
  )
  assert.deepEqual(
    titles.map((_, i) => columnAverage(common, i)),
    [9, 8, 7],
  )
  assert.deepEqual(comparisonRows([...titles, undefined], true), [])
  assert.deepEqual(comparisonRows([...titles, title(rating('IGDB', 10))], true), [])
})

test('Comparateur · les avis positifs restent distincts et les plateformes absentes ne valent jamais zéro', () => {
  const a = title(rating('Steam', 9, true), rating('IGDB presse', 6))
  const b = title(rating('Steam', 8, true), rating('IGDB', 9))
  const rows = comparisonRows([a, b])
  assert.deepEqual(
    rows.map((r) => r.key),
    ['Watch Peak/10', 'IGDB/10', 'Steam%'],
  )
  assert.equal(columnAverage(rows, 0), null)
  assert.equal(columnAverage(rows, 1), 9)
  assert.equal(leadingIndex(rows[1]), -1)
  assert.equal(leadingIndex(rows[2]), 0)
  assert.equal(columnAverage(comparisonRows([a, b], true), 1), null)
  assert.deepEqual(comparisonRows([a, title(rating('Steam', 9))], true), [])
})

test('Comparateur · aucun trophée en cas d’égalité visible, tri stable et notes manquantes en dernier', () => {
  const all = comparisonRows([
    title(rating('IMDb', 8.9)),
    undefined,
    title(rating('IMDb', 8.92)),
    title(rating('IMDb', 7.3)),
  ])
  assert.equal(leadingIndex(all[1]), -1)
  const columns = [8, null, 9, 8, null].map((score, i) => ({ id: ids[i], score }))
  assert.deepEqual(orderByRating(columns, false), [ids[2], ids[0], ids[3], ids[1], ids[4]])
  assert.deepEqual(orderByRating(columns, true), [ids[0], ids[3], ids[2], ids[1], ids[4]])
  assert.equal(columns[1].score, null)
})
