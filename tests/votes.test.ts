import { test } from 'node:test'
import assert from 'node:assert/strict'
import { animeDistribution, rating, withDistribution } from '../server/ratings.ts'
import { matchSeasonRows } from '../server/episodes.ts'
import { dailyChart, parseTrending } from '../server/trending.ts'
import { summary } from '../server/directory.ts'
import {
  mergeCommunity,
  titleVotes,
  episodeVotes,
  type Episode,
  type Title,
  scoreSources,
} from '../shared/model.ts'
import { voteText } from '../shared/votes.ts'
import { rankedTrends, spotlightTrends } from '../shared/trends.ts'
import { currentTitle, mergeObservations, withoutScores } from '../shared/freshness.ts'
import { shareModel } from '../shared/shareData.ts'
import { episodeSourceUrl } from '../shared/providerLinks.ts'

const episode: Episode = {
  s: 1,
  e: 1,
  name: 'Pilot',
  scores: { IMDb: 7, TMDB: 9 },
  imdbVotes: 12,
  voteCounts: { TMDB: 7 },
  cacheAt: { IMDb: 1000, TMDB: 1000 },
}
const item: Title = {
  id: 'series-tt1234567',
  name: 'Series',
  year: '2025',
  kind: 'series',
  episodes: [episode],
  genres: [],
  ratings: [rating('TMDB', 'TMDB', '', 8, 10, 75)!],
  fetchedAt: new Date(1000).toISOString(),
}
test('Community stays first, has no external action, and withdrawals remove the count', () => {
  const data = mergeCommunity(item, [
    { season: 0, episode: 0, score: 7, votes: 8 },
    { season: 1, episode: 1, score: 10, votes: 1 },
  ])
  assert.equal(data.ratings[0].source, 'Watch Peak')
  assert.equal(data.ratings[0].url, '')
  const ep = data.episodes[0]
  assert.equal(episodeSourceUrl(data, ep, 'Watch Peak'), undefined)
  assert.deepEqual(scoreSources(ep.scores)[0], ['Watch Peak', 10])
  assert.equal(titleVotes(data.ratings), 83)
  assert.equal(episodeVotes(ep), 20)
  assert.equal(episodeVotes(ep, 'Watch Peak'), 1)
  assert.equal(episodeVotes(ep, 'TVmaze'), undefined)
  assert.equal(shareModel(data, '?source=Watch+Peak&season=1', 'fr').episodeVotes, '1 note')
  assert.equal(shareModel(data, '', 'en').sources[0].votes, '8 ratings')
  const compact = summary(data)
  assert.equal(compact.peak?.score, 26 / 3)
  assert.equal(compact.peak?.votes, 20)
  assert.equal(compact.peak?.sources, 3)
  assert.equal(compact.episodes.length, 0)
  const withdrawn = mergeCommunity(data, [])
  assert.deepEqual(withdrawn, item)
  assert.deepEqual(scoreSources(withdrawn.episodes[0].scores)[0], ['Watch Peak', undefined])
  assert.equal(episodeVotes(withdrawn.episodes[0], 'Watch Peak'), undefined)
})
test('Vote labels separate reviews, critics and the audience and never infer missing counts', () => {
  const press = rating('IGDB presse', 'IGDB', '', 81, 100, 11)!
  const steam = rating('Steam', 'Steam', '', 88, 100, 29, true)!
  assert.equal(titleVotes([press, steam]), undefined)
  assert.equal(titleVotes([press, steam], 'Steam'), 29)
  assert.equal(voteText(11, 'fr', false, press), '11 critiques')
  assert.equal(voteText(29, 'en', false, steam), '29 reviews')
  assert.equal(voteText(47129, 'en'), '47,129 ratings')
  for (const n of [undefined, 0, -1, 1.3, NaN]) assert.equal(voteText(n, 'en'), '')
  const bins = { 1: 1, 2: 2, 3: 1, 4: 2, 5: 4, 6: 1, 7: 3, 8: 2, 9: 1, 10: 3 }
  assert.equal(withDistribution({ ...press, count: undefined }, bins)?.count, 20)
  assert.equal(withDistribution(press, bins)?.count, 11)
  assert.equal(withDistribution(press, { ...bins, 10: 0.5 })?.distribution, undefined)
})
test('Provider vote counts travel with validated episodes and cached observations', () => {
  const ep: Episode = { s: 1, e: 2, date: '2023-01-03', name: 'Second', scores: {} }
  const row = { s: 1, e: 2, date: '2023-01-03', score: 9, votes: 75 }
  matchSeasonRows([ep], [row, row], 'Trakt')
  matchSeasonRows([ep], [{ ...row, date: '2024-01-01' }], 'TMDB')
  assert.equal(episodeVotes(ep), undefined)
  matchSeasonRows([ep], [row], 'Trakt')
  matchSeasonRows([ep], [{ ...row, votes: 10 }], 'TMDB')
  assert.equal(episodeVotes(ep), 85)
  const next = {
    ...item,
    episodes: [{ ...episode, scores: { TMDB: 4 }, voteCounts: { TMDB: 1 }, cacheAt: { TMDB: 900 } }],
    fetchedAt: new Date(2000).toISOString(),
  }
  const retained = mergeObservations(item, next).episodes[0]
  assert.equal(retained.scores.TMDB, 9)
  assert.equal(episodeVotes(retained, 'TMDB'), 7)
  assert.equal(episodeVotes(retained, 'IMDb'), 12)
  assert.equal(withoutScores(item).episodes[0].voteCounts, undefined)
  assert.equal(
    episodeVotes(
      currentTitle({ ...item, episodes: [{ ...episode, cacheAt: { TMDB: 1e6 } }] }, 2000).episodes[0],
    ),
    undefined,
  )
})
test('Only complete anime histograms provide vote totals', () => {
  const ani = rating('AniList', 'AniList', '', 83, 100)
  const bins = Array.from({ length: 10 }, (_, i) => ({ score: (i + 1) * 10, amount: i }))
  assert.equal(animeDistribution(ani, bins)?.count, 45)
  assert.equal(animeDistribution(ani, bins.slice(1))?.count, undefined)
  assert.equal(animeDistribution(ani, [bins[1], ...bins.slice(1)])?.count, undefined)
  const k = rating('Kitsu', 'Kitsu', '', 90, 100)
  const frequencies = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [i + 2, '1']))
  assert.equal(animeDistribution(k, frequencies)?.count, 19)
  assert.deepEqual(animeDistribution(k, frequencies)?.distribution, [2, 2, 2, 2, 2, 2, 2, 2, 2, 1])
  assert.equal(animeDistribution(k, { ...frequencies, 10: '-1' })?.count, undefined)
})
test('Daily trends match exact ids, filter by medium and never count live viewers as votes', async () => {
  const movie = { id: 1, title: 'Film', media_type: 'movie', vote_count: 90 }
  const tv = {
    id: 2,
    name: 'Show',
    media_type: 'tv',
    vote_count: 27,
    backdrop_path: '/show.jpg',
    overview: '  Résumé  ',
  }
  const hits: string[] = []
  const daily = await dailyChart(
    [movie, { ...movie, adult: true }, tv, { ...tv, media_type: 'person' }, { ...tv, id: 3 }],
    async (key) => {
      hits.push(key)
      return key === 'tv/3' ? 'invalid' : 'tt1234567'
    },
  )
  assert.deepEqual(hits, ['movie/1', 'tv/2', 'tv/3'])
  assert.deepEqual(
    daily.map((x) => x.id),
    ['movie-tt1234567', 'series-tt1234567'],
  )
  const items = parseTrending(
    [
      {
        watchers: 350,
        show: {
          title: 'Show',
          ids: { imdb: 'tt1234567' },
          votes: 8,
          overview: 'Summary',
          images: { fanart: ['media.trakt.tv/shows/123/large/fanart.webp'] },
        },
      },
    ],
    'series',
  )
  const feed = { items, daily, at: 1 }
  const top = rankedTrends(feed)[0]
  assert.equal(top.id, 'series-tt1234567')
  assert.equal(top.background, 'https://image.tmdb.org/t/p/w1280/show.jpg')
  assert.equal(top.synopsis, 'Résumé')
  assert.equal(top.englishSynopsis, 'Summary')
  assert.equal(items[0].background, 'https://media.trakt.tv/shows/123/large/fanart.webp')
  const longFeed = {
    ...feed,
    daily: [...daily, ...[3, 4, 5, 6].map((i) => ({ ...daily[1], id: 'series-tt123456' + i }))],
  }
  assert.deepEqual(spotlightTrends(longFeed), rankedTrends(longFeed).slice(0, 4))
  assert.equal(spotlightTrends(longFeed)[0].id, top.id)
  assert.equal(rankedTrends(longFeed).length, 6)
  assert.equal(top.votes, 35)
  assert.equal(top.watchers, 350)
  assert.deepEqual(top.charts, [
    { name: 'TMDB', rank: 2 },
    { name: 'Trakt', rank: 1 },
  ])
  assert.deepEqual(rankedTrends(feed, 'Séries')[0].charts, [
    { name: 'TMDB', rank: 1 },
    { name: 'Trakt', rank: 1 },
  ])
  assert.deepEqual(rankedTrends({ ...feed, daily: [daily[0], ...daily] })[0].charts, top.charts)
  assert.deepEqual(rankedTrends(feed, 'Tout', 'Trakt')[0].charts, [{ name: 'Trakt', rank: 1 }])
  assert.equal(rankedTrends(feed, 'Séries', 'Trakt')[0].votes, 8)
  assert.equal(rankedTrends(feed, 'Films', 'TMDB')[0].votes, 90)
  assert.equal(rankedTrends({ ...feed, items: [] }).length, 2)
  assert.equal(rankedTrends({ ...feed, daily: undefined }).length, 1)
})
