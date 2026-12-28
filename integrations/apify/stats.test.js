import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, heatmap, parseInput } from './stats.js'

const show = episodes => ({name: '<Show & Co>', id: 1, _embedded: {episodes:
  episodes.map(([season, number, average]) => ({season, number, rating: {average}}))}})

test('trim and cap searches, validate run sizes', () => {
  assert.deepEqual(parseInput({shows:[' A ', 'A']}), {queries:['A'], windowSize:3})
  for (const shows of [[], [null], [' '], Array(11).fill('test')])
    assert.throws(() => parseInput({shows}))
  assert.throws(() => parseInput({shows:['A'], windowSize:1.5}))
})
test('unrated episodes, specials, numbering gaps and seasons break runs', () => {
  const {rows, summary} = analyze(show([[1,null,10],[1,1,9],[1,2,null],[1,3,10],[1,5,10],[2,1,9]]), 2)
  assert.equal(rows.length,5)
  assert.equal(rows[1].rating,null)
  assert.equal(rows[1].seasonMean,9.67)
  assert.equal(summary.mean,9.5)
  assert.equal(summary.bestRun,null)
  assert.equal(summary.rated,4)
})
test('earliest tied run wins and report escapes data', () => {
  const data = analyze(show([[1,1,8.2],[1,2,8.4],[1,3,8.2]]), 2)
  assert.deepEqual(data.summary.bestRun,{season:1,from:1,to:2,mean:8.3})
  assert.deepEqual(data.rows.map(e => e.inBestRun),[true,true,false])
  assert.match(heatmap([data],2), /&lt;Show &amp; Co&gt;/)
  assert.equal(analyze(show([]),3).summary.topEpisode,null)
})
