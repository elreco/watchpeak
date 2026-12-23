import { currentTitle, episodeCacheTimes, needsObservation } from '../shared/freshness.ts'
import { home, validId, type Title } from '../shared/model.ts'
import { imdbEpisodeLink } from '../shared/providerLinks.ts'

const [origin, ...args] = process.argv.slice(2)
const base = new URL(origin || 'http://127.0.0.1:8080')
const expected = new Set(
  args.filter((arg) => arg.startsWith('--require=')).flatMap((arg) => arg.slice(10).split(',')),
)
const titles = args.filter((arg) => !arg.startsWith('--require='))
if (!titles.length) titles.push(home, 'movie-tt0816692', 'game-1245620', 'anime-16498')
if (titles.some((id) => !validId.test(id)) || base.username || base.password)
  throw new Error('URL ou identifiant de titre invalide')

const providers = [
  'IMDb',
  'AlloCiné',
  'AlloCiné presse',
  'TMDB',
  'Trakt',
  'TVmaze',
  'Steam',
  'AniList',
  'Kitsu',
  'MyAnimeList',
  'IGDB',
  'IGDB presse',
  'RAWG',
]
const observed = new Set<string>()
function age(time?: number) {
  return time === undefined ? 'inconnu' : Math.max(0, Math.floor((Date.now() - time) / 1000)) + ' s'
}
async function request(path: string) {
  const response = await fetch(new URL(path, base), {
    signal: AbortSignal.timeout(25000),
    cache: 'no-store',
  })
  if (!response.ok) throw Error('HTTP ' + response.status)
  return response.json()
}
console.log('Instance', base.origin, '·', new Date().toISOString())
for (const id of titles) {
  try {
    const data: Title = await request('/ui/title/' + id)
    if (data.id !== id) throw Error('Identifiant inattendu')
    const title = currentTitle(data, Date.now())
    console.log('\n' + id, title.cached ? 'sans relevé récent' : 'collecté le ' + title.fetchedAt)
    if (title.cached || !title.ratings.length) console.log('  Aucune note externe sur le titre.')
    if (
      title.ratings.length !== data.ratings.length ||
      title.episodes.some(
        (ep, i) => Object.keys(ep.scores).length !== Object.keys(data.episodes[i].scores).length,
      )
    ) {
      console.error('  Réponse contenant des données expirées ou sans horodatage requis.')
      process.exitCode = 1
    }
    for (const r of title.ratings) {
      observed.add(r.source)
      console.log(
        ' ',
        r.source,
        r.raw,
        r.count ? '· n=' + r.count : '',
        r.source === 'IMDb' && title.imdbDaily
          ? '· fichier quotidien du ' + title.imdbDaily.runDate + ' · publié il y a'
          : needsObservation(r.source)
            ? '· relevé'
            : '· cache HTTP',
        age(r.cacheAt),
      )
    }
    const links = title.episodes.filter((ep) => imdbEpisodeLink(id, ep)?.exact)
    if (links.length)
      console.log(
        '  Liens directs vers IMDb ·',
        links.length + '/' + title.episodes.length,
        'épisodes · les liens seuls ne comptent pas dans la moyenne',
      )
    for (const [source, stamp] of episodeCacheTimes(title)) {
      const covered = title.episodes.filter((ep) => ep.scores[source] !== undefined)
      const latest = covered.at(-1)!
      console.log(
        ' ',
        source,
        covered.length + '/' + title.episodes.length,
        'épisodes · dernier S' + latest.s + ' E' + latest.e,
        '· âge maximal connu',
        age(stamp),
      )
      observed.add(source + ':episodes')
    }
  } catch (e) {
    console.error(id, e instanceof Error ? e.message : 'Erreur')
    process.exitCode = 1
  }
}
try {
  const scores = await request('/ui/votes/' + titles[0])
  if (!Array.isArray(scores)) throw Error('Réponse inattendue')
  console.log('\nWatch Peak · lecture communautaire OK ·', scores.length, 'agrégats sur', titles[0])
  observed.add('Watch Peak')
} catch {
  console.log('\nWatch Peak · lecture communautaire indisponible')
}
console.log(
  'Sans note de titre sur cet échantillon ·',
  providers.filter((name) => !observed.has(name)).join(', ') || 'aucune',
)
console.log(
  'Une absence peut venir du titre, du cache, du quota ou de la configuration. Voir docs/connecteurs.md.',
)
for (const provider of expected)
  if (!observed.has(provider)) {
    console.error('Source requise absente ·', provider)
    process.exitCode = 1
  }
