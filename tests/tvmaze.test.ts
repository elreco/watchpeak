import test from 'node:test'
import assert from 'node:assert/strict'
import { tvmazeEpisode, tvmazeVotes } from '../server/tvmaze.ts'
import { summary } from '../server/directory.ts'
import { episodeVotes } from '../shared/model.ts'

const show = { id: 169, url: 'https://www.tvmaze.com/shows/169/breaking-bad', rating: { average: 9.2 } }
function episode(number: number, id: number, average = 8.2) {
  return tvmazeEpisode({
    number,
    season: 1,
    name: 'Épisode ' + number,
    url: 'https://www.tvmaze.com/episodes/' + id + '/test',
    image: { medium: 'small-' + number, original: 'large-' + number },
    rating: { average },
  })
}
function html(text: string) {
  return new Response(text, { headers: { 'content-type': 'text/html; charset=UTF-8' } })
}
function row(id: number, count: string, average = 8.2, type = 'episode') {
  return (
    '<li><span data-url="/vote/vote?' +
    type +
    '_id=' +
    id +
    '"></span>' +
    '<b itemprop="ratingValue">' +
    average +
    '</b> (<span itemprop="ratingCount">' +
    count +
    '</span> votes)</li>'
  )
}

test('TVmaze · deux pages partagées, épisodes associés par identifiant et moyenne', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(url)
    assert.equal(options.redirect, 'error')
    if (url === show.url) return html(row(169, '691', 9.2, 'show'))
    return html(
      [
        row(99, '7'),
        row(12, '71'),
        row(11, '121'),
        row(13, '97', 8.9),
        row(14, '42'),
        row(14, '10'),
        row(15, '3.2'),
        row(16, '0'),
        row(17, '6').replace('ratingCount', 'missing'),
        row(18, '56'),
      ].join(''),
    )
  })
  const episodes = Array.from({ length: 8 }, (_, i) => episode(i + 1, 11 + i))
  episodes[0].voteCounts = { Trakt: 3 }
  episodes[0].scores.Trakt = 7
  const other = episode(4, 12)
  assert.deepEqual(
    await Promise.all([tvmazeVotes(show, episodes), tvmazeVotes(show, [other])]),
    [691, 691],
  )
  assert.deepEqual(calls, [show.url, show.url + '/episodes'])
  assert.deepEqual(
    episodes.map((e) => episodeVotes(e, 'TVmaze')),
    [121, 71, undefined, undefined, undefined, undefined, undefined, 56],
  )
  assert.equal(episodeVotes(episodes[0]), 124)
  assert.equal(episodeVotes(other), 71)
  assert.equal(episodes[2].scores.TVmaze, 8.2)
})

test('TVmaze · aucune requête hors domaine et conservation des notes en cas d’échec', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    throw Error('Hors ligne')
  })
  const ep = episode(1, 11)
  for (const url of [
    'https://example.org/shows/169/test',
    show.url + '?x=1',
    show.url.replace('169', '1'),
  ]) {
    assert.equal(await tvmazeVotes({ ...show, url }, [ep]), undefined)
  }
  assert.equal(calls.length, 0)
  const anime = { id: 919, url: 'https://www.tvmaze.com/shows/919/test' }
  await tvmazeVotes(anime, [ep])
  assert.deepEqual(calls, [anime.url + '/episodes'])
  assert.equal(ep.scores.TVmaze, 8.2)
  assert.equal(episodeVotes(ep), undefined)
})

test('Accueil · l’original du meilleur épisode a une miniature de secours, les listes gardent la miniature', () => {
  const episodes = [episode(1, 11), episode(2, 12, 9.1)]
  const title = {
    id: 'tv-169',
    kind: 'series' as const,
    name: 'Test',
    year: '',
    episodes,
    genres: [],
    ratings: [],
    fetchedAt: new Date().toISOString(),
  }
  const { peak } = summary(title)
  assert.equal(peak?.episode, 2)
  assert.equal(peak?.image, 'large-2')
  assert.equal(peak?.thumbnail, 'small-2')
  assert.equal(episodes[1].image, 'small-2')
  delete episodes[1].originalImage
  assert.equal(summary(title).peak?.image, 'small-2')
  assert.equal(summary(title).peak?.thumbnail, undefined)
})
