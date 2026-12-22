import { lookup } from '../server/catalog.ts'
import { picks } from '../shared/picks.ts'
import { home, type Title } from '../shared/model.ts'
import { writeFile } from 'node:fs/promises'
// Small editorial selection for discovery and a cold start during upstream outages.
// No third-party IMDb scores or anime API archives are packaged.
const data: Title[] = []
for (const p of picks) {
  if (p.kind === 'anime') continue
  try {
    const t = await lookup(p.id)
    const { ratings, episodes } = t
    const item = {
      ...t,
      episodes:
        t.id === home
          ? episodes.map(({ imdbVotes, cacheAt, ...e }) => ({
              ...e,
              scores: {},
            }))
          : [],
      ratings: [],
    }
    data.push(item as Title)
    console.log(
      p.id,
      t.name,
      ratings.map((x) => x.source),
      episodes.length,
    )
  } catch {
    console.warn('Indisponible', p.id)
  }
  await new Promise((resolve) => setTimeout(resolve, 850))
}
if (data.length < 20 || data[0]?.id !== home || data[0].episodes.length !== 62)
  throw Error('Sélection incomplète')
await writeFile('server/selection.local.json', JSON.stringify(data, null, 2) + '\n')
