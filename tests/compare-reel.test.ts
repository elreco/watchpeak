import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { comparisonIds, duelPath, sourceRows } from '../shared/compare.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { home, type Title } from '../shared/model.ts'
import { reelModel } from '../src/reel.ts'
import { resolvePage } from '../server/html.ts'
const title: Title = {
  id: home,
  name: 'Sample',
  kind: 'series',
  year: '2021',
  genres: [],
  ratings: [],
  episodes: [],
  fetchedAt: new Date().toISOString(),
}
const pair = duelPath(home, 'game-1245620')
test('Le comparatif accepte une paire de médias différents y compris après connexion et exclut les doublons', async () => {
  assert.equal(returnPathAfterLogin(pair + '&lang=de&token=secret'), pair + '&lang=de')
  const safe = comparisonIds(new URLSearchParams('left=' + home + '&right=' + home))
  assert.equal(safe[0], home)
  assert.notEqual(safe[1], home)
  assert.match(safe[1], /^series-/)
  assert.doesNotMatch(duelPath('https://x', '..%2f'), /https|%/)
  const page = await resolvePage(
    '/comparer',
    'https://watchpeak.example',
    new URLSearchParams(pair.split('?')[1]),
  )
  assert.equal(page.query, pair.split('?')[1])
  assert.equal(page.status, 200)
})
test('Les pourcentages ne sont pas assimilés aux moyennes, y compris dans la vidéo', () => {
  const r = { source: 'Steam', via: 'Steam', url: '', raw: '95 %', value: 9.5, positive: true }
  const game = { ...title, ratings: [r] }
  const rows = sourceRows(game, { ...title, ratings: [{ ...r, positive: false, raw: '9.5' }] })
  assert.equal(rows.length, 2)
  assert.equal(rows[1].right, undefined)
  const video = reelModel(game, '', 'fr')
  assert.equal(video.score, null)
  assert.equal(video.percent, '95 %')
  assert.equal(reelModel(title, '', 'fr').available, false)
})
test('La vidéo suit la saison, la source et la date. Les épisodes non notés ne deviennent pas des zéros.', () => {
  const series = {
    ...title,
    imdbDaily: { runDate: '2026-01-02', publishedAt: Date.now(), personal: false },
    episodes: [
      { s: 1, e: 1, name: 'A', scores: { IMDb: 10, TVmaze: 8 } },
      { s: 2, e: 1, name: 'B', scores: { IMDb: 9, TVmaze: 6 } },
      { s: 2, e: 2, name: 'C', scores: { TVmaze: 6 } as Record<string, number> },
    ],
  }
  const scene = reelModel(series, '?season=2&source=IMDb', 'fr')
  assert.equal(scene.score, 9)
  assert.equal(scene.rows.flat().length, 2)
  assert.equal(scene.rows[0][1].v, null)
  assert.equal(scene.daily, 'IMDb · 2026-01-02')
  assert.equal(scene.best, 'S2 E1')
  assert.equal(reelModel(series, '?source=TVmaze', 'fr').daily, '')
  series.imdbDaily.personal = true
  assert.equal(reelModel(series, '', 'fr').available, false)
})
test('Le favicon comporte les variantes SVG, ICO et iOS adaptées aux onglets', () => {
  const ico = readFileSync('public/favicon.ico')
  assert.deepEqual(
    Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.readUInt8(6 + i * 16)),
    [16, 32, 48, 64],
  )
  assert.equal(readFileSync('public/apple-touch-icon.png').readUInt32BE(16), 180)
  assert.match(readFileSync('public/brand/favicon.svg', 'utf8'), /prefers-color-scheme:\s*dark/)
})
