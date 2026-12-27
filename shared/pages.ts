import { type Locale, translator } from './locale.ts'
import {
  aggregate,
  validId,
  inAverage,
  labels,
  scoreText,
  singular,
  type Card,
  type FilmographyData,
  type Rating,
  type Title,
  type Kind,
  type Community,
} from './model.ts'
import { analyze, points, code } from './analytics.ts'
import { picks } from './picks.ts'

export const kinds = Object.keys(labels) as Kind[]
export const slugs: Record<Kind, string> = {
  series: 'series',
  movie: 'movies',
  game: 'games',
  anime: 'anime',
}
export const categoryPath = (kind: Kind, rank = false) =>
  (rank ? '/rankings/' : '/explore/') + slugs[kind]
const titlePrefix = '/title/'
export const personIdFromPath = (path: string) =>
  Number(/^\/person\/([1-9]\d{0,8})$/.exec(path)?.[1]) || undefined
export const personPath = (id: number) => '/person/' + id
export const titlePath = (item: Pick<Card, 'id'>) => titlePrefix + item.id
export function titleIdFromPath(path: string) {
  const id = path.startsWith(titlePrefix) ? path.slice(titlePrefix.length) : ''
  return validId.test(id) ? id : ''
}
export const frontIDs = ['movie-tt0816692', 'series-tt11280740', 'game-1245620', 'series-tt0903747']
export const featuredPicks = [
  'series-tt0944947',
  'movie-tt15239678',
  'series-tt4574334',
  'movie-tt6751668',
  'series-tt11126994',
  'movie-tt0468569',
  'series-tt2356777',
  'movie-tt1375666',
]
export const topics = {
  series:
    'Découvrez les séries saison par saison. Explorez la grille des épisodes et comparez la régularité des notes.',
  movie: 'Comparez les notes des spectateurs par film et par plateforme.',
  game: 'Comparez les notes des joueurs et le pourcentage d’avis positifs sur Steam.',
  anime: 'Comparez les animés par saison, de la note globale aux épisodes les mieux notés.',
}
export type Editorial = {
  date: string
  items: Record<string, { poster?: string; url: string }>
}
export type DailyItem = Card & {
  votes?: number
  background?: string
  synopsis?: string
  englishSynopsis?: string
}
export type TrendingItem = DailyItem & { watchers: number }
export type Trending = { at: number; items: TrendingItem[]; daily?: DailyItem[]; lead?: Title }
export type CatalogueReference = Pick<Title, 'name' | 'year' | 'poster' | 'cast'> & {
  kind: 'series' | 'movie'
  sourceURL: string
  synopsis?: string
  rating?: Rating
}
export type PageData = {
  reference?: CatalogueReference
  watchEnabled?: boolean
  trending?: Trending
  locale?: Locale
  path: string
  origin: string
  status: number
  query: string
  title?: Title
  person?: FilmographyData
  community?: Community[]
  communityAt?: number
  config: { url: string; key: string; appleServiceId?: string } | null
  selection: Title[]
  editorial?: Editorial
}
export const pageKind = (path: string) =>
  kinds.find((k) => categoryPath(k) === path || categoryPath(k, true) === path)
export const indexPaths = [
  '/',
  ...kinds.flatMap((k) => [categoryPath(k), categoryPath(k, true)]),
  '/compare',
  '/methodology',
  '/api',
  '/pricing',
  '/install',
  ...picks.map(titlePath),
]
export const otherPaths = [
  '/studio',
  '/watchlist',
  '/workspace',
  '/poll',
  '/auth/callback',
  '/design-system',
]
export const categoryTitle = (kind: Kind, rank: boolean) =>
  rank
    ? 'Classement des ' + { series: 'séries', game: 'jeux vidéo', anime: 'animés', movie: 'films' }[kind]
    : { series: 'Séries', game: 'Jeux vidéo', anime: 'Animés', movie: 'Films' }[kind] + ' à découvrir'
export const rankingValue = (t: Title) =>
  t.kind === 'game'
    ? (t.ratings.find((r) => r.source === 'Steam' && r.positive)?.value ?? null)
    : aggregate(t.ratings)
export function ordered(list: Title[], kind: Kind) {
  return list
    .filter((t) => t.kind === kind && rankingValue(t) !== null)
    .sort((a, b) => rankingValue(b)! - rankingValue(a)!)
}
export function shortTitle(t: Card) {
  return t.name.replace(/\s*[:·]\s*League of Legends$/i, '').replace(/\s*— Remastered$/i, '')
}
export function episodeLeaders(t: Title) {
  return points(t.episodes)
    .filter((e): e is typeof e & { v: number } => e.v !== null)
    .sort((a, b) => b.v - a.v)
    .slice(0, 3)
}
export function overview(t: Title, locale: Locale = 'fr') {
  if (locale !== 'fr') {
    const tr = translator(locale)
    const { rated, avg } = analyze(points(t.episodes))
    const top = rated.slice().sort((a, b) => b.v - a.v)[0]
    const score = aggregate(t.ratings)
    const count = t.ratings.filter(inAverage).length
    const positive = t.ratings.find((r) => r.positive)
    const values = [
      score !== null
        ? tr('Score global') +
          ' ' +
          scoreText(score) +
          '/10 (' +
          count +
          ' ' +
          tr(count === 1 ? 'source' : 'sources') +
          ')'
        : null,
      positive
        ? positive.source + ' ' + positive.raw + ' ' + tr('Avis positifs').toLocaleLowerCase(locale)
        : null,
      top
        ? tr('Moyenne des épisodes') +
          ' ' +
          scoreText(avg) +
          '/10 (' +
          rated.length +
          ' ' +
          tr(rated.length === 1 ? 'épisode' : 'épisodes') +
          ')'
        : null,
      top
        ? tr('Meilleur épisode') + ' · ' + code(top) + ' ' + top.name + ' (' + scoreText(top.v) + '/10)'
        : null,
      !top && count
        ? t.ratings
            .filter(inAverage)
            .map((r) => r.source + ' ' + r.raw)
            .join(' · ')
        : null,
    ].filter(Boolean)
    return values.length ? values.join(' · ') : tr('En attente des sources')
  }
  const total = aggregate(t.ratings)
  const counted = t.ratings.filter(inAverage)
  const count = counted.length
  const first =
    total === null
      ? 'Aucune moyenne disponible pour ' + t.name + '.'
      : t.name +
        ' obtient ' +
        scoreText(total) +
        '/10 sur Watch Peak, d’après ' +
        count +
        ' source' +
        (count === 1 ? '' : 's') +
        '.'
  if (t.episodes.length) {
    const { rated, seasons, avg } = analyze(points(t.episodes))
    const best = [...rated].sort((a, b) => b.v - a.v)[0]
    const season = [...seasons].filter((s) => s.avg !== null).sort((a, b) => b.avg! - a.avg!)[0]
    if (best) {
      return [
        first,
        'Les ' + rated.length + ' épisodes notés affichent une moyenne de ' + scoreText(avg) + '/10.',
        'Avec ' +
          scoreText(best.v) +
          '/10, « ' +
          best.name +
          ' » (' +
          code(best) +
          ') ' +
          (rated.filter((p) => scoreText(p.v) === scoreText(best.v)).length > 1
            ? 'partage la meilleure note.'
            : 'est l’épisode le mieux noté.'),
        season && seasons.length > 1
          ? 'La saison ' +
            season.s +
            ' arrive en tête avec ' +
            scoreText(season.avg) +
            '/10 sur ' +
            season.count +
            ' épisodes notés.'
          : '',
      ]
        .filter(Boolean)
        .join(' ')
    }
  }
  const sorted = counted.sort((a, b) => b.value - a.value)
  const pct = t.ratings.find((r) => r.positive)
  return [
    first,
    count >= 2
      ? 'Les notes vont de ' +
        scoreText(sorted.at(-1)!.value) +
        '/10 chez ' +
        sorted.at(-1)!.source +
        ' à ' +
        scoreText(sorted[0].value) +
        '/10 chez ' +
        sorted[0].source +
        '.'
      : '',
    pct
      ? pct.source + ' indique ' + pct.raw + ' d’avis positifs. Ce pourcentage est exclu de la moyenne.'
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}
export function snippet(t: Title) {
  const count = t.episodes.length
  const score = aggregate(t.ratings)
  const headline = [singular[t.kind], t.year?.replace(/–$/, '')].filter(Boolean).join(' · ')
  const lead =
    score === null ? headline + '.' : headline + ' · ' + scoreText(score) + '/10 sur Watch Peak.'
  return (
    lead +
    ' ' +
    (count
      ? 'Comparez les notes des ' +
        count +
        ' épisodes de ' +
        t.name +
        ' et repérez les meilleures saisons.'
      : 'Retrouvez les notes de ' + t.name + ', leur nombre et les écarts entre les sources.')
  )
}
