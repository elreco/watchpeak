import * as icons from 'simple-icons'
import { writeFile, copyFile, mkdir } from 'node:fs/promises'
const labels = {
  AniList: 'Anilist',
  IMDb: 'Imdb',
  IGDB: 'Igdb',
  Kitsu: 'Kitsu',
  Letterboxd: 'Letterboxd',
  Metacritic: 'Metacritic',
  MyAnimeList: 'Myanimelist',
  'Rotten Tomatoes': 'Rottentomatoes',
  Simkl: 'Simkl',
  Steam: 'Steam',
  TMDB: 'Themoviedatabase',
  Trakt: 'Trakt',
}
const logos = Object.fromEntries(
  Object.entries(labels).map(([name, key]) => {
    const { path, hex } = icons['si' + key]
    return [name, { path, fill: '#' + hex }]
  }),
)
await writeFile('shared/logos.json', JSON.stringify(logos, null, 2) + '\n')
await mkdir('public/flags', { recursive: true })
for (const flag of ['fr', 'gb', 'es', 'de', 'it', 'br'])
  await copyFile('node_modules/flag-icons/flags/4x3/' + flag + '.svg', 'public/flags/' + flag + '.svg')
await copyFile('node_modules/flag-icons/LICENSE', 'public/flags/LICENSE.txt')
