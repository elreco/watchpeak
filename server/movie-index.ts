import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Card } from '../shared/model.ts'

// A small, optional CC0 catalogue for keyless installations and publisher outages.
// Only inflate once needed. Avoid keeping tens of thousands of objects in memory.
let records: Buffer | undefined
const catalogue = () =>
  (records ??= gunzipSync(readFileSync(new URL('./movies.tsv.gz', import.meta.url)), {
    maxOutputLength: 8 * 1024 * 1024,
  }))
export const movieTerm = (q: string) =>
  q
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

function readMovie(data: Buffer, start: number): Card {
  const end = data.indexOf(10, start)
  const [id, year, name] = data.toString('utf8', start, end).split('\t')
  return { id: 'movie-' + id, kind: 'movie', year, name }
}
export function localMovie(id: string) {
  if (!/^tt\d{7,10}$/.test(id)) return
  const data = catalogue()
  const at = data.indexOf('\n' + id + '\t')
  if (at >= 0) return readMovie(data, at + 1)
}
export function localMovies(query: string): Card[] {
  const term = movieTerm(query)
  if (term.length < 2) return []
  if (/^tt\d{7,10}$/.test(term)) {
    const card = localMovie(term)
    return card ? [card] : []
  }
  const data = catalogue()
  const hits = new Map<string, Card>()
  // Try exact titles before prefixes and words within a title.
  for (const pattern of ['\t' + term + '\n', '\t' + term, ' ' + term]) {
    let at = data.indexOf(10) + 1
    while (hits.size < 7 && (at = data.indexOf(pattern, at)) !== -1) {
      const start = data.lastIndexOf(10, at) + 1
      const film = readMovie(data, start)
      const title = movieTerm(film.name)
      if (title.includes(term)) hits.set(film.id, film)
      at = data.indexOf(10, at) + 1
    }
    if (hits.size === 7) break
  }
  return [...hits.values()]
}
