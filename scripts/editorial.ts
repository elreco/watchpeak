import { writeFile, mkdir, readFile, stat } from 'node:fs/promises'
import { animeShows } from '../server/crosswalk.ts'
import { picks } from '../shared/picks.ts'
import { json as fetchData } from '../server/network.ts'
await mkdir('.cache', { recursive: true })
async function json(url: string) {
  const key = '.cache/' + encodeURIComponent(url)
  try {
    if (Date.now() - (await stat(key)).mtimeMs < 3600000) return JSON.parse(await readFile(key, 'utf8'))
  } catch {}
  for (let i = 0; i < 3; i++) {
    try {
      const data = await fetchData(url, {}, 12000)
      await writeFile(key, JSON.stringify(data))
      console.log(url)
      return data
    } catch {
      console.log('relance', url)
    }
  }
  throw Error(url)
}

// Only public TVmaze credits and images. A MAL season does not inherit the entire show's score.
const items: Record<
  string,
  {
    poster?: string
    url: string
  }
> = {}
for (const [id, [tv]] of Object.entries(animeShows)) {
  const d = await json('https://api.tvmaze.com/shows/' + tv)
  items['anime-' + id] = { poster: d.image?.medium, url: d.url }
}
for (const t of picks.filter((p) =>
  [
    'series-tt0903747',
    'series-tt0944947',
    'series-tt11280740',
    'series-tt3032476',
    'series-tt5180504',
    'series-tt7366338',
  ].includes(p.id),
)) {
  const show = await json('https://api.tvmaze.com/lookup/shows?imdb=' + t.id.split('-')[1])
  items[t.id] = { url: show.url }
}
await writeFile(
  'server/editorial.local.json',
  JSON.stringify({ date: new Date().toISOString().slice(0, 10), items }, null, 2) + '\n',
)
