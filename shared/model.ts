export type Kind = 'series' | 'movie' | 'game' | 'anime'
export const labels = { series: 'Séries', movie: 'Films', game: 'Jeux', anime: 'Animés' }
export const singular = { series: 'Série', movie: 'Film', game: 'Jeu', anime: 'Animé' }
export const validId = /^(?:(?:series|movie)-tt\d{7,10}|(?:tv|game|anime)-[1-9]\d{0,8})$/
export interface Card {
  id: string
  name: string
  originalName?: string
  kind: Kind
  year: string
  poster?: string
}
export interface Rating {
  source: string
  // Oldest known cache time, including the original observation for partner feeds.
  cacheAt?: number
  via: string
  value: number
  raw: string
  url: string
  count?: number
  distribution?: number[]
  // A proportion of positive reviews is not an average rating.
  positive?: boolean
}
export interface Episode {
  s: number
  e: number
  name: string
  image?: string
  originalImage?: string
  date?: string
  tvmazeUrl?: string
  imdbId?: string
  imdbVotes?: number
  voteCounts?: Record<string, number>
  minutes?: number
  scores: Record<string, number>
  cacheAt?: Record<string, number>
}
export interface CastMember {
  id: number
  name: string
  photo?: string
  role?: string
}
export interface FilmographyData extends CastMember {
  credits: {
    kind: 'series' | 'movie'
    name: string
    year: string
    path: string
    poster?: string
    role?: string
  }[]
}
export interface Title extends Card {
  cast?: CastMember[]
  genres: string[]
  background?: string
  episodes: Episode[]
  ratings: Rating[]
  runtime?: string
  fetchedAt: string
  cached?: boolean
  // A verified season may belong to a larger IMDb series.
  imdbSeriesId?: string
  traktSlug?: string
  allocineId?: number
  metacriticSlug?: string
  // The personal reader has local lookup links, and never generates share cards.
  imdbDaily?: { runDate: string; publishedAt: number; personal: boolean }
  peak?: {
    sources: number
    votes?: number
    season: number
    episode: number
    name: string
    image?: string
    thumbnail?: string
    score: number
    count: number
  }
}
export const home = 'series-tt0903747'
export const keyOf = (ep: Pick<Episode, 's' | 'e'>) => ep.s + 'x' + ep.e
export const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
// Old observations and shared links can still contain retired sources.
export const retiredSource = (name: string) => name === 'AlloCiné presse' || name === 'IGDB presse'
export const isPress = (r: Rating) => retiredSource(r.source)
export const inAverage = (r: Rating) => !r.positive && !isPress(r)
export const communityName = 'Watch Peak'
// Preserve the provider name in the API while identifying platform-specific player ratings on screen and in exports.
export const sourceLabel = (name: string) => (name === 'Metacritic' ? 'Metacritic PC' : name)
export const communityFirst = (a: string, b: string) =>
  Number(b === communityName) - Number(a === communityName)
export function validCount(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0
}
// Totals refer to votes, never unique people. Only include sources used in the score.
export function titleVotes(ratings: Rating[], source?: string) {
  let total = 0
  for (const r of ratings)
    if ((source ? r.source === source : inAverage(r)) && validCount(r.count)) total += r.count
  return total || undefined
}
export function episodeVotes(ep: Episode, source?: string) {
  let total = 0
  for (const key of Object.keys(ep.scores)) {
    if (source && key !== source) continue
    const n = key === 'IMDb' ? ep.imdbVotes : ep.voteCounts?.[key]
    if (validCount(n)) total += n
  }
  return total || undefined
}
export function aggregate(ratings: Rating[]) {
  const values = ratings.filter(inAverage).map((r) => r.value)
  return mean(values)
}
// Stabilise half-tenths after aggregating decimal scores (e.g. 8.2 and 7.7).
export const scoreText = (n?: number | null) => {
  if (n == null) return '—'
  const rounded = Math.round((n + 1e-10) * 10) / 10
  return rounded === 10 ? '10' : rounded.toFixed(1)
}
export const num = (n: number) => n.toLocaleString('fr-FR')
export type Community = {
  season: number
  episode: number
  score: number
  votes: number
  distribution?: number[] | null
}
export type UserVotes = Record<string, number>
// UI placeholders never enter the numeric model, stats, averages or API.
export function scoreSources(scores: Episode['scores']) {
  return [
    [communityName, scores[communityName]],
    ...Object.entries(scores).filter(([k]) => k !== communityName),
  ] as [string, number | undefined][]
}
export function mergeCommunity(title: Title, community: Community[]): Title {
  const votes = new Map(community.map((v) => [v.season + 'x' + v.episode, v]))
  const overall = votes.get('0x0')
  // Catalogue previews may already have the community average.
  const ratings = title.ratings.filter((r) => r.source !== 'Watch Peak')
  if (overall)
    ratings.unshift({
      source: 'Watch Peak',
      via: 'Watch Peak',
      value: overall.score,
      raw: scoreText(overall.score) + '/10',
      url: '',
      count: overall.votes,
      distribution: overall.distribution ?? undefined,
    })
  return {
    ...title,
    ratings,
    episodes: title.episodes.map((e) => {
      const vote = votes.get(keyOf(e))
      if (vote)
        return {
          ...e,
          scores: { ...e.scores, 'Watch Peak': vote.score },
          voteCounts: { ...e.voteCounts, 'Watch Peak': vote.votes },
        }
      if (!Object.hasOwn(e.scores, 'Watch Peak')) return e
      const { voteCounts, ...rest } = e
      const counts = { ...voteCounts }
      delete counts['Watch Peak']
      const scores = { ...e.scores }
      delete scores['Watch Peak']
      return Object.keys(counts).length ? { ...rest, scores, voteCounts: counts } : { ...rest, scores }
    }),
  }
}
