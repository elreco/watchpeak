import type { Title } from './model.ts'

export const offerTypes = {
  flatrate: 'Abonnement',
  free: 'Gratuit',
  ads: 'Avec publicité',
  rent: 'Location',
  buy: 'Achat',
} as const
export type WatchOffer = {
  type: keyof typeof offerTypes
  provider: string
  icon?: string
  price?: number
  href: string
}
export type WatchOptions = { country: 'FR'; link?: string; offers: WatchOffer[] }

export const watchableId = /^(movie|series)-(tt\d{7,10})$/
export function watchId(title: Title) {
  if (watchableId.test(title.id)) return title.id
  // Only verified series-level mappings. Never match different releases by name.
  if (
    (title.kind === 'anime' || title.kind === 'series') &&
    title.imdbSeriesId &&
    /^tt\d{7,10}$/.test(title.imdbSeriesId)
  )
    return 'series-' + title.imdbSeriesId
}
