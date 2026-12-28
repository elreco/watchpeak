import { Actor, log } from 'apify'
import { setTimeout as wait } from 'node:timers/promises'
import { analyze, heatmap, parseInput } from './stats.js'

async function lookup(q) {
  const path = /^\d+$/.test(q) ? 'shows/' + q + '?' : 'singlesearch/shows?q=' + encodeURIComponent(q) + '&'
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch('https://api.tvmaze.com/' + path + 'embed=episodes', {
      headers: { 'User-Agent': 'WatchPeakEpisodeRatings/1.0' },
      signal: AbortSignal.timeout(15000)
    })
    if (response.status === 404) return null
    if (response.ok) return response.json()
    if (response.status !== 429 && response.status < 500) throw Error('TVmaze HTTP ' + response.status)
    await wait(3000 * (attempt + 1))
  }
  throw Error('TVmaze unavailable after three attempts')
}

await Actor.main(async () => {
  const { queries, windowSize } = parseInput((await Actor.getInput()) ?? {})
  const results = [], missing = [], seen = new Set()
  for (const q of queries) {
    const show = await lookup(q)
    if (!show) missing.push(q)
    else if (!seen.has(show.id)) {
      seen.add(show.id)
      const result = analyze(show, windowSize)
      results.push(result)
      const { rows } = result
      for (let i = 0; i < rows.length; i += 250) await Actor.pushData(rows.slice(i, i + 250))
    }
    await wait(550)
  }
  await Actor.setValue('OUTPUT', { windowSize, shows: results.map(r => r.summary), missing })
  await Actor.setValue('heatmap.html', heatmap(results, windowSize), { contentType: 'text/html; charset=utf-8' })
  log.info('Processed ' + results.length + ' shows. Unmatched queries: ' + missing.length)
})
