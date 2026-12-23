import { pageHead } from '../server/seo.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { points, analyze, measures, band } from '../shared/analytics.ts'
import { scope } from '../shared/share.ts'
import type { Episode } from '../shared/model.ts'
import { batchScores, normalizeSeasons, matchSeasonRows } from '../server/episodes.ts'
import { rating, withDistribution, wikiScores } from '../server/ratings.ts'
import { renderCard, shareSVG } from '../server/share.ts'
import { selection } from '../server/catalog.ts'

const episode = (s: number, e: number, n?: number): Episode => ({
  s,
  e,
  name: 'Épisode ' + e,
  scores: n === undefined ? {} : { A: n },
})
test('Les trous, notes manquantes et changements de saison interrompent les séries', () => {
  const eps = [
    episode(1, 1, 7.95),
    episode(1, 2),
    episode(1, 3, 9),
    episode(1, 5, 9),
    episode(2, 1, 8.5),
    episode(2, 2, 9),
    episode(2, 3, 9.5),
  ]
  const data = points(eps.reverse())
  const stats = analyze(data)
  assert.equal(stats.good, 6)
  assert.equal(stats.best.length, 3)
  assert.equal(stats.best[0].s, 2)
  assert.equal(stats.trioAvg, 9)
  assert.equal(stats.rise?.delta, 0.5)
  assert.equal(stats.seasons[1].delta, 1)
  assert.equal(
    stats.counts.reduce((x, y) => x + y),
    6,
  )
  assert.equal(stats.median, 9)
  assert.equal(analyze(points(eps, 'A', 1)).trioAvg, null)
  assert.equal(analyze(points(eps, 'A', 1)).rise, undefined)
  assert.equal(analyze(points(eps, 'B')).median, null)
  assert.equal(analyze(points(eps, 'B')).avg, null)
  assert.deepEqual(measures([7, 9]), { avg: 8, median: 8, span: 2, deviation: 1 })
  assert.equal(band(null), undefined)
})
test('Appariement Trakt par saison, numéro et date, sans identifiant ambigu', () => {
  const ep = [1, 2, 3, 4, 5].map((e) => ({ ...episode(1, e), date: '2026-01-10' }))
  const rows = normalizeSeasons([
    {
      number: 1,
      episodes: ep.map(({ s, e }) => ({
        number: e,
        season: s,
        ids: { imdb: e <= 2 ? 'tt9000001' : 'tt900000' + e },
        first_aired: e === 3 ? '2026-01-13' : '2026-01-11',
        rating: 8.25,
        votes: e === 5 ? 0 : 10,
      })),
    },
  ])
  const ids = matchSeasonRows(ep, rows, 'Trakt')
  assert.deepEqual([...ids.keys()], ['tt9000004', 'tt9000005'])
  batchScores(ids, {
    tt9000004: { rating: 9.1, ratingCount: 123 },
    tt9000005: { rating: 9, ratingCount: 0 },
  })
  assert.deepEqual(ep[0].scores, { Trakt: 8.25 })
  assert.deepEqual(ep[2].scores, {})
  assert.deepEqual(ep[3].scores, { Trakt: 8.25, IMDb: 9.1 })
  assert.equal(ids.get('tt9000004')?.imdbVotes, 123)
  assert.deepEqual(ep[4].scores, {})
})
test('Les votes des spectateurs nécessitent les dix effectifs, sans estimation', () => {
  const r = rating('Trakt', 'Trakt', '', 8.4)
  assert.equal(withDistribution(r, { 1: 4, 9: 5 })?.distribution, undefined)
  const bins = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, i + 15]))
  assert.equal(withDistribution(r, bins)?.distribution?.[9], 24)
})
test('Les critiques PC et les recommandations OpenCritic restent distinctes', () => {
  const row = (id: string, v: string, platform?: string) => ({
    mainsnak: { datavalue: { value: v } },
    qualifiers: {
      P447: [{ datavalue: { value: { id } } }],
      P400: platform ? [{ datavalue: { value: { id: platform } } }] : [],
    },
  })
  const rows = wikiScores(
    [
      row('Q21039459', '97%'),
      row('Q21039459', '95/100'),
      row('Q150248', '96/100', 'Q63184502'),
      row('Q2366665', '9/10'),
      row('Q131917281', '94/100', 'Q1406'),
    ],
    'Q64826862',
    true,
  )
  assert.deepEqual(
    rows.map((r) => [r.source, r.value]),
    [
      ['OpenCritic', 9.5],
      ['Gameblog', 9],
      ['CriticDB', 9.4],
    ],
  )
})
test('Partage · périmètre, URL publique, échappement, aucune donnée privée', () => {
  const title = { ...selection()[0], name: 'A & B <test>' }
  title.episodes = title.episodes.map((ep) => ({ ...ep, scores: { TVmaze: 8 } }))
  const params = new URLSearchParams('season=2&source=TVmaze&axes=seasons&token_hash=privé')
  assert.equal(scope(params, title).query, '?season=2&source=TVmaze&axes=seasons')
  assert.equal(scope(new URLSearchParams('season=97&source=missing'), title).query, '')
  assert.equal(scope(new URLSearchParams('view=list&season=5'), title).query, '?season=5&view=list')
  assert.equal(scope(new URLSearchParams('view=curve'), title).query, '?view=curve')
  assert.equal(scope(new URLSearchParams('view=unknown'), title).query, '')
  assert.equal(scope(new URLSearchParams('view=list'), { ...title, episodes: [] }).query, '')
  const svg = shareSVG(title, params)
  assert.match(svg, /A &amp; B &lt;test&gt;/)
  assert.match(svg, /Saison 2/)
  assert.doesNotMatch(svg, /privé|token_hash/)
  const html = pageHead({
    path: '/titre/' + title.id,
    title,
    query: '?' + params,
    selection: [],
    origin: 'https://example.test',
    config: null,
    status: 200,
  })
  assert.match(html, /og:image/)
  assert.match(html, /\.png\?season=2&amp;source=TVmaze/)
  assert.doesNotMatch(html, /<test>|token_hash/)
})
test('Images de partage · PNG paysage et story', () => {
  for (const [format, w, h] of [
    ['landscape', 1200, 630],
    ['story', 1080, 1920],
  ] as const) {
    const png = renderCard(selection()[0], new URLSearchParams({ format }))
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), w)
    assert.equal(png.readUInt32BE(20), h)
  }
})
