import { comparisonLimit } from './compare.ts'
import { analyze, bands } from './analytics.ts'
import { validId, type Community } from './model.ts'

export const monthlyLimit = 200000
export const demoScores = [7.6, 8.3, 8.1, 8.9, 9.4, 8, 7.8, 9.1, 9.6, 9.3]
export const isList = (ids: string[]) =>
  ids.length >= 2 &&
  ids.length <= comparisonLimit &&
  new Set(ids).size === ids.length &&
  ids.every((id) => validId.test(id))
export function parseScores(input: string) {
  const values = input
    .trim()
    .split(/[\s,;]+/)
    .map((x) => (x === '-' ? null : /^\d{1,2}(?:\.\d+)?$/.test(x) ? Number(x) : NaN))
  if (
    values.length > 500 ||
    !values.some((v) => v !== null) ||
    values.some((v) => v !== null && !(v >= 1 && v <= 10))
  )
    return
  return values
}
function round(value: number | null) {
  return value == null ? null : Math.round((value + Number.EPSILON) * 1000) / 1000
}
export function sequenceStats(scores: (number | null)[]) {
  const series = analyze(scores.map((v, i) => ({ s: 1, e: i + 1, v, name: '', scores: {} })))
  const peak = series.rated.reduce((best, p) => (p.v > best.v ? p : best), series.rated[0])
  return {
    scale: 10,
    count: series.rated.length,
    missing: scores.length - series.rated.length,
    mean: round(series.avg),
    median: round(series.median),
    standardDeviation: round(series.deviation),
    best: peak ? { episode: peak.e, score: peak.v } : null,
    streakAtLeast8: series.best.map((x) => x.e),
    bestTrio: series.trio.length
      ? { episodes: series.trio.map((x) => x.e), mean: round(series.trioAvg) }
      : null,
    distribution: bands.map(([min], i) => ({ min, count: series.counts[i] })),
  }
}
export function comparisonRow(id: string, rows: Community[]) {
  const overall = rows.find((x) => x.season === 0 && x.episode === 0)
  const episodes = rows.filter((x) => x.season > 0)
  return {
    id,
    score: overall?.score ?? null,
    votes: overall?.votes ?? 0,
    episodesRated: episodes.length,
    bestEpisode:
      episodes.sort((a, b) => b.score - a.score || a.season - b.season || a.episode - b.episode)[0] ??
      null,
  }
}
export const tools = {
  audience_ratings: {
    title: 'Notes du public',
    path: '/v1/audience/',
    paid: false,
    method: 'GET',
    hint: 'Compare les plateformes sur 10. Choisis une saison pour obtenir les notes par épisode.',
  },
  find_titles: {
    title: 'Rechercher un titre',
    path: '/v1/titles',
    paid: false,
    method: 'GET',
    hint: 'Cherche un film, une série, un jeu ou un animé. Clique sur un résultat pour consulter ses notes.',
  },
  community_ratings: {
    title: 'Notes des membres',
    path: '/v1/ratings/',
    paid: false,
    method: 'GET',
    hint: 'Consulte la moyenne du titre et les notes par épisode.',
  },
  analyze_ratings: {
    title: 'Analyser mes notes',
    path: '/v1/analyze',
    paid: true,
    method: 'POST',
    hint: 'Envoie jusqu’à 500 notes dans l’ordre des épisodes. Un tiret marque un épisode manquant.',
  },
  compare_titles: {
    title: 'Comparer des titres',
    path: '/v1/compare',
    paid: true,
    method: 'POST',
    hint: 'Compare de deux à cinq titres. Ajoute includeAudience pour obtenir le détail par plateforme.',
  },
  community_history: {
    title: 'Historique des notes',
    path: '/v1/history/',
    paid: true,
    method: 'GET',
    hint: 'Jusqu’à 365 relevés, les jours où cinq membres au moins ont noté le titre.',
  },
} as const
export type ToolName = keyof typeof tools
export const toolNames = Object.keys(tools) as ToolName[]
