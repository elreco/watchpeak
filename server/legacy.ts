import { json, optional } from './network.ts'

export async function legacy(imdb: string, tmdb: number, series: boolean) {
  if (process.argv.includes('--imdb-personal')) return
  const base = process.env.WATCHPEAK_DATA_URL?.replace(/\/$/, '')
  if (!base || !/^tt\d+$/.test(imdb)) return
  const type = series ? 'shows' : 'movies'
  const media = Number.isSafeInteger(tmdb) && tmdb > 0 ? base + '/' + type + '/' + tmdb : undefined
  // Localized metadata only. The historic rating routes may serve stale data without timestamps.
  const details = media ? await optional(json(media + '?language=fr', {}, 3200)) : undefined
  return { title: details?.title ?? details?.name }
}
