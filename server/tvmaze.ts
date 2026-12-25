import { refreshMs } from '../shared/freshness.ts'
import { validCount, type Episode } from '../shared/model.ts'
import { cached, optional, providerPage } from './network.ts'

interface TVmazeEpisode {
  season: number
  number: number
  name: string
  url: string
  airdate?: string
  image?: { medium?: string; original?: string } | null
  runtime?: number
  rating?: { average?: number | null }
}

export function tvmazeEpisode(a: TVmazeEpisode, cacheAt?: number): Episode {
  const score = a.rating?.average
  return {
    s: a.season,
    e: a.number,
    name: a.name,
    tvmazeUrl: a.url,
    date: a.airdate,
    image: a.image?.medium ?? a.image?.original,
    originalImage: a.image?.original,
    minutes: a.runtime,
    scores: score ? { TVmaze: score } : {},
    cacheAt: cacheAt !== undefined && score ? { TVmaze: cacheAt } : undefined,
  }
}

type Votes = Map<number, { average: number; count: number } | null>

// TVmaze's JSON has the average only. Its public pages group the corresponding
// ratingCount by TVmaze ID, including specials and episodes in reverse order.
function readCounts(html: string, type: 'show' | 'episode'): Votes {
  const counts: Votes = new Map()
  for (const match of html.matchAll(/\bdata-url="\/vote\/vote\?(show|episode)_id=([1-9]\d{0,9})"/g)) {
    if (match[1] !== type) continue
    const id = Number(match[2])
    const row = html
      .slice(match.index + match[0].length, match.index + 600)
      .split(/<\/li>|<\/p>|data-url=/, 1)[0]
    const average = Number(/itemprop="ratingValue">\s*(\d{1,2}(?:\.\d+)?)\s*</.exec(row)?.[1])
    const count = Number(/itemprop="ratingCount">\s*(\d+)\s*</.exec(row)?.[1])
    counts.set(
      id,
      !counts.has(id) && average > 0 && average <= 10 && validCount(count) ? { average, count } : null,
    )
  }
  return counts
}

function countsFor(url: string, type: 'show' | 'episode') {
  return cached('tvmaze-votes:' + url, refreshMs, async () => {
    const page = await providerPage(url, 2000)
    return page && readCounts(page.html, type)
  })
}

function matchingCount(counts: Votes | undefined, id: number, score?: number | null) {
  const entry = counts?.get(id)
  return entry && entry.average === score ? entry.count : undefined
}

export async function tvmazeVotes(
  show: { id: number; url: string; rating?: { average?: number | null } } | undefined,
  episodes: Episode[],
) {
  if (!show || !show.url) return
  const match = /^https:\/\/www\.tvmaze\.com\/shows\/([1-9]\d{0,8})\/[a-z0-9-]+$/.exec(show.url)
  if (!match || Number(match[1]) !== show.id) return
  const [series, rows] = await Promise.all([
    show.rating?.average ? optional(countsFor(show.url, 'show')) : undefined,
    episodes.some((ep) => ep.scores.TVmaze && ep.tvmazeUrl)
      ? optional(countsFor(show.url + '/episodes', 'episode'))
      : undefined,
  ])
  if (rows?.size) {
    for (const ep of episodes) {
      const id = /^https:\/\/www\.tvmaze\.com\/episodes\/([1-9]\d{0,9})\//.exec(ep.tvmazeUrl ?? '')
      if (!id) continue
      const count = matchingCount(rows, Number(id[1]), ep.scores.TVmaze)
      if (count) (ep.voteCounts ??= {}).TVmaze = count
    }
  }
  return matchingCount(series, show.id, show.rating?.average)
}
