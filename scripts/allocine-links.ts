import { readFile, writeFile, rename } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { movieTerm } from '../server/movie-index.ts'
import { allocineIds } from '../shared/providerLinks.ts'

// Optional offline rebuild. The live server never calls Wikidata.
// Only CC0 identifiers, scoped to a media kind. Drop collisions in both directions.
export function matchIdentifiers(tsv: string, type: 'series' | 'movie') {
  const ids = new Map<string, string>()
  const reverse = new Map<string, string>()
  for (const line of tsv.split(/\r?\n/)) {
    const row = /^"(tt\d{7,10})"\t"([1-9]\d{0,8})"$/.exec(line)
    if (!row) continue
    const [, imdb, ac] = row
    ids.set(imdb, ids.has(imdb) && ids.get(imdb) !== ac ? '' : ac)
    reverse.set(ac, reverse.has(ac) && reverse.get(ac) !== imdb ? '' : imdb)
  }
  return [...ids]
    .flatMap(([imdb, ac]) => (ac && reverse.get(ac) === imdb ? [type + '-' + imdb + '\t' + ac] : []))
    .sort()
}

async function download(query: string) {
  const source = new URL('https://query.wikidata.org/sparql')
  source.searchParams.set('query', query)
  const r = await fetch(source, {
    headers: {
      Accept: 'text/tab-separated-values',
      'User-Agent': 'WatchPeak/1.0 (https://www.watchpeak.app/) identifier-mapping',
    },
    signal: AbortSignal.timeout(60000),
    redirect: 'error',
  })
  if (!r.ok || !r.headers.get('Content-Type')?.includes('tab-separated'))
    throw Error('Export indisponible')
  return r.text()
}
if (import.meta.main) {
  const input = process.argv[2]
  const records = new Set<string>()
  for (const [type, prop, min] of [
    ['movie', 'P1265', 60000],
    ['series', 'P1267', 7000],
  ] as const) {
    const tsv = input
      ? await readFile(input + '/' + prop + '.tsv', 'utf8')
      : await download(
          'SELECT ?imdb ?allocine WHERE { ?item wdt:' + prop + ' ?allocine; wdt:P345 ?imdb . }',
        )
    const rows = matchIdentifiers(tsv, type)
    if (rows.length < min) throw Error('Export incomplet')
    for (const row of rows) records.add(row)
    console.log(type, rows.length)
  }
  for (const [id, ac] of Object.entries(allocineIds))
    if (!records.has(id + '\t' + ac)) throw Error('Identifiant à vérifier ' + id)
  const load = (name: string, query: string) =>
    input ? readFile(input + '/' + name + '.tsv', 'utf8') : download(query)
  const titles = await load(
    'film-names',
    'SELECT ?imdb ?allocine ?name WHERE { ?item wdt:P1265 ?allocine; wdt:P345 ?imdb; wdt:P1476 ?name . }',
  )
  const dates = await load(
    'film-years',
    'SELECT ?imdb ?allocine (MIN(YEAR(?date)) AS ?year) WHERE { ?item wdt:P1265 ?allocine; wdt:P345 ?imdb; wdt:P577 ?date . } GROUP BY ?imdb ?allocine',
  )
  const years = new Map<string, string>()
  const names = new Map<string, { name: string; priority: number }>()
  for (const line of dates.split(/\r?\n/)) {
    const row = /^"(tt\d+)"\t"(\d+)"\t(18\d\d|19\d\d|20\d\d)$/.exec(line)
    if (row && records.has('movie-' + row[1] + '\t' + row[2])) years.set(row[1], row[3])
  }
  for (const line of titles.split(/\r?\n/).sort()) {
    const row = /^"(tt\d+)"\t"(\d+)"\t(".*")@[\w-]+$/.exec(line)
    if (!row || !records.has('movie-' + row[1] + '\t' + row[2])) continue
    let name: string
    try {
      name = JSON.parse(row[3]).trim()
    } catch {
      continue
    }
    if (!name || name.length > 200 || /[\u0000-\u001f\u007f]/.test(name) || !movieTerm(name)) continue
    const priority = line.endsWith('@fr') ? 2 : line.endsWith('@en') ? 1 : 0
    if ((names.get(row[1])?.priority ?? -1) < priority) names.set(row[1], { name, priority })
  }
  if (names.size < 48000 || years.size < 55000) throw Error('Catalogue de films incomplet')
  const rows = [...names]
    .map(([id, { name }]) => [id, years.get(id) ?? '', name, movieTerm(name)].join('\t'))
    .sort()
  console.log('titres hors ligne', rows.length)
  const movies = 'server/movies.tsv.gz'
  await writeFile(
    movies + '.tmp',
    gzipSync('imdb\tyear\tname\tquery\n' + rows.join('\n') + '\n', { level: 9 }),
  )
  const file = 'server/allocine.tsv.gz'
  await writeFile(
    file + '.tmp',
    gzipSync('title\tallocine\n' + [...records].join('\n') + '\n', { level: 9 }),
  )
  await rename(file + '.tmp', file)
  await rename(movies + '.tmp', movies)
}
