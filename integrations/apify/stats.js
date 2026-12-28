const license = 'https://creativecommons.org/licenses/by-sa/4.0/'
const avg = values => values.length ? Number((values.reduce((a,b) => a+b, 0) / values.length).toFixed(2)) : null
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function parseInput({ shows, windowSize = 3 } = {}) {
  if (!Array.isArray(shows) || !shows.length || shows.length > 10 ||
      shows.some(s => typeof s !== 'string' || !s.trim() || s.length > 120))
    throw Error('Provide one to ten non-empty show names or IDs, each up to 120 characters.')
  if (!Number.isInteger(windowSize) || windowSize < 2 || windowSize > 10)
    throw Error('windowSize must be an integer from 2 to 10.')
  return { queries: [...new Set(shows.map(s => s.trim()))], windowSize }
}

export function analyze(show, windowSize) {
  const groups = new Map()
  for (const e of show._embedded.episodes) {
    if (!Number.isInteger(e.season) || e.season < 1 || !Number.isInteger(e.number) || e.number < 1) continue
    const rating = e.rating?.average
    if (!groups.has(e.season)) groups.set(e.season, [])
    groups.get(e.season).push({
      show: show.name, tvmazeId: show.id, season: e.season, episode: e.number,
      title: e.name, airdate: e.airdate || null,
      rating: Number.isFinite(rating) && rating > 0 && rating <= 10 ? rating : null,
      source: e.url, license, inBestRun: false
    })
  }
  let best = [], bestTotal = -1
  const rows = []
  for (const season of groups.values()) {
    season.sort((a,b) => a.episode - b.episode)
    const seasonMean = avg(season.map(e => e.rating).filter(x => x !== null))
    season.forEach((e, i) => {
      e.seasonMean = seasonMean
      const run = season.slice(i, i + windowSize)
      if (run.length !== windowSize || run.some((x,j) => x.rating === null || x.episode !== e.episode + j)) return
      // Sum integer tenths so a floating point rounding error cannot break a tie.
      const total = run.reduce((sum,x) => sum + Math.round(10 * x.rating), 0)
      if (total > bestTotal) { best = run; bestTotal = total }
    })
    rows.push(...season)
  }
  for (const e of best) e.inBestRun = true
  const rated = rows.filter(e => e.rating !== null)
  const peak = rated.reduce((a,b) => !a || b.rating > a.rating ? b : a, null)
  return {
    summary: {
      show: show.name, tvmazeId: show.id, source: show.url, license,
      episodes: rows.length, rated: rated.length, mean: avg(rated.map(e => e.rating)),
      topEpisode: peak && { season: peak.season, episode: peak.episode, title: peak.title, rating: peak.rating },
      bestRun: best.length ? { season: best[0].season, from: best[0].episode,
        to: best.at(-1).episode, mean: avg(best.map(e => e.rating)) } : null,
    },
    rows,
  }
}

export function heatmap(results, windowSize) {
  const blocks = results.map(({summary: s, rows}) => {
    const run = s.bestRun
    const label = run ? 'S' + run.season + ' · E' + run.from + '–' + run.to + ' · ' + run.mean + '/10' : 'No complete run'
    const groups = Map.groupBy(rows, row => row.season)
    const lines = [...groups].map(([n, episodes]) => {
      const tiles = episodes.map(e => {
        const v = e.rating
        const color = v === null ? '#4a5064' : v >= 9 ? '#b5ef90' : v >= 8 ? '#61d8c8' : v >= 7 ? '#94b9ff' : v >= 6 ? '#ffc482' : '#ff8b89'
        return `<span class="${e.inBestRun ? 'best' : ''}" style="background:${color};color:${v === null ? 'white' : '#111326'}"><small>E${e.episode}</small>${v?.toFixed(1) ?? '–'}</span>`
      }).join('')
      return '<div><b>S' + n + '</b><article>' + tiles + '</article></div>'
    }).join('')
    return '<section><h2>' + escape(s.show) + '</h2><p>' + s.rated + '/' + s.episodes + ' rated · Mean ' +
      (s.mean ?? '–') + ' · Best run: ' + label + '</p>' + lines + '<footer>TVmaze ID ' + s.tvmazeId + '</footer></section>'
  })
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Episode ratings</title>
  <style>body{background:#101320;color:#fff;font:16px system-ui;margin:4vw auto;max-width:1060px;padding:12px}
  section{margin:38px 0}div{display:flex;margin:8px 0}article{display:flex;flex-wrap:wrap;gap:6px;flex:1}
  b{width:3.2em;padding-top:12px}span{padding:6px;width:42px;text-align:center;border-radius:6px;font-weight:bold}
  small{display:block;font-size:11px}p,footer{color:#c3cae0}footer{font-size:13px}.best{outline:2px solid white;outline-offset:1px}</style>
  <h1>TV episode ratings</h1><p>Scores out of 10. White outlines mark the best ${windowSize} consecutive episodes in one season. Dashes mean no rating.</p>
  ${blocks.join('')}<footer>Source: TVmaze · Ratings and adaptation licensed under CC BY-SA 4.0 · ${license}</footer></html>`
}
