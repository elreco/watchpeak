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
  date?: string
  tvmazeUrl?: string
  imdbId?: string
  imdbVotes?: number
  minutes?: number
  scores: Record<string, number>
  cacheAt?: Record<string, number>
}
export interface Title extends Card {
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
  // The personal reader has local lookup links, and never generates share cards.
  imdbDaily?: { runDate: string; publishedAt: number; personal: boolean; confirmedAt?: number }
  peak?: {
    cacheAt?: number
    url: string
    season: number
    episode: number
    name: string
    image?: string
    score: number
    count: number
  }
}
export const home = 'series-tt0903747'
export const keyOf = (ep: Pick<Episode, 's' | 'e'>) => ep.s + 'x' + ep.e
export const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
// A provider's critic panel must not give it a second vote in the audience average.
export const isPress = (r: Rating) => r.source === 'AlloCiné presse' || r.source === 'IGDB presse'
export const inAverage = (r: Rating) => !r.positive && !isPress(r)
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
export type Community = { season: number; episode: number; score: number; votes: number }
export type UserVotes = Record<string, number>
// UI placeholders never enter the numeric model, stats, averages or API.
export function scoreSources(scores: Episode['scores']) {
  const rows: [string, number | undefined][] = Object.entries(scores)
  if (!Object.hasOwn(scores, 'Watch Peak')) rows.push(['Watch Peak', undefined])
  return rows
}
export function mergeCommunity(title: Title, community: Community[]): Title {
  const votes = new Map(community.map((v) => [v.season + 'x' + v.episode, v]))
  const overall = votes.get('0x0')
  // Catalogue previews may already have the community average.
  const ratings = title.ratings.filter((r) => r.source !== 'Watch Peak')
  if (overall)
    ratings.push({
      source: 'Watch Peak',
      via: 'Watch Peak',
      value: overall.score,
      raw: scoreText(overall.score) + '/10',
      url: '/titre/' + title.id,
      count: overall.votes,
    })
  return {
    ...title,
    ratings,
    episodes: title.episodes.map((e) => {
      const vote = votes.get(keyOf(e))
      if (vote) return { ...e, scores: { ...e.scores, 'Watch Peak': vote.score } }
      if (!Object.hasOwn(e.scores, 'Watch Peak')) return e
      const scores = { ...e.scores }
      delete scores['Watch Peak']
      return { ...e, scores }
    }),
  }
}
