import {
  aggregate,
  communityName,
  episodeVotes,
  mean,
  mergeCommunity,
  type Title,
  type Community,
} from './model.ts'

// A deliberate allow-list shared by filters, examples and the two public transports.
// Unknown sources (including retired critic scores in old caches) never enter an average.
export const audienceSources = [
  communityName,
  'IMDb',
  'AlloCiné',
  'TMDB',
  'Trakt',
  'TVmaze',
  'IGDB',
  'Metacritic',
  'RAWG',
  'Steam',
  'AniList',
  'MyAnimeList',
  'Kitsu',
] as const
export type AudienceSource = (typeof audienceSources)[number]
export const episodePageSize = 50
const round = (n: number | null) => (n === null ? null : Math.round((n + 1e-10) * 1000) / 1000)

export function audienceData(
  title: Title,
  members: Community[] | undefined,
  { source, season, offset = 0 }: { source?: AudienceSource; season?: number; offset?: number } = {},
  allowed: readonly string[] = audienceSources,
) {
  const sources = audienceSources.filter(
    (s) =>
      (!source || s === source) &&
      (s === communityName || allowed.includes(s)) &&
      (s !== 'Metacritic' || title.kind === 'game') &&
      !(s === 'IMDb' && title.imdbDaily?.personal),
  )
  const t = mergeCommunity(title, members ?? [])
  const rows = t.ratings.filter((r) => sources.some((s) => s === r.source))
  const ratings = sources.flatMap((name) => {
    const row = rows.find((r) => r.source === name)
    if (!row && name !== communityName) return []
    return [
      {
        source: name,
        metric: row?.positive ? ('positive_percent' as const) : ('rating' as const),
        score: row && !row.positive ? round(row.value) : null,
        percent: row?.positive ? round(row.value * 10) : null,
        raw: row?.raw ?? null,
        votes: row?.count ?? (name === communityName && members ? 0 : null),
        via: row?.via ?? name,
        url: row?.url || null,
        distribution: row?.distribution?.length === 10 ? row.distribution : null,
      },
    ]
  })
  const seasons = [...new Set(t.episodes.map((e) => e.s))].filter((s) => s > 0).sort((a, b) => a - b)
  const episodes = season ? t.episodes.filter((e) => e.s === season).sort((a, b) => a.e - b.e) : []
  const page = episodes.slice(offset, offset + episodePageSize)
  return {
    id: t.id,
    name: t.name,
    kind: t.kind,
    year: t.year,
    scale: 10 as const,
    average: round(aggregate(rows)),
    ratings,
    seasons,
    season: season ?? null,
    episodes: page.map((ep) => {
      const ratings = sources.flatMap((name) => {
        const score = ep.scores[name]
        return Number.isFinite(score)
          ? [{ source: name, score: round(score)!, votes: episodeVotes(ep, name) ?? null }]
          : []
      })
      return {
        season: ep.s,
        episode: ep.e,
        name: ep.name,
        imdbId: ep.imdbId ?? null,
        average: round(mean(ratings.map((r) => r.score))),
        ratings,
      }
    }),
    nextOffset: offset + page.length < episodes.length ? offset + page.length : null,
  }
}
export type AudienceData = ReturnType<typeof audienceData>
