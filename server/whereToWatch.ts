import { z } from 'zod'
import { offerTypes, watchableId, type WatchOffer, type WatchOptions } from '../shared/watch.ts'
import { cached, json, optional, providerPage } from './network.ts'

export function watchEnabled() {
  const { JUSTWATCH_WIDGET_KEY, JUSTWATCH_WEBPAGE, JUSTWATCH_IFRAME_KEY } = process.env
  return Boolean(
    JUSTWATCH_WIDGET_KEY &&
    JUSTWATCH_IFRAME_KEY &&
    JUSTWATCH_WEBPAGE &&
    URL.canParse(JUSTWATCH_WEBPAGE) &&
    new URL(JUSTWATCH_WEBPAGE).protocol === 'https:',
  )
}

const context = z.object({
  provider: z.string().trim().min(1).max(100),
  providerId: z.int().positive(),
  monetizationType: z.string(),
  price: z.number().nonnegative().optional(),
  currency: z.string().optional(),
})
const titleRef = z.object({
  objectType: z.enum(['show', 'movie']),
  jwEntityId: z.string().regex(/^t[sm]\d{1,12}$/),
})
function secureUrl(value: string, origin: string) {
  const url = new URL(value)
  if (url.origin === origin && !url.username && !url.password) return url
}
// Decode attribution metadata to label the offer, but never reconstruct the link
// from its destination. The complete JustWatch clickout carries the partner id.
export function parseWidget(html: string, type: 'movie' | 'show', key: string) {
  const offers = new Map<string, WatchOffer>()
  let entity: string | undefined
  for (const block of html.split(/<div\s+class="jw-offer(?: [^"]*)?"/i).slice(1, 81)) {
    try {
      const href = block.match(/<a\b[^>]*\bhref="([^"]+)"/i)?.[1]?.replaceAll('&amp;', '&')
      if (!href || href.length > 8192 || href.includes(key)) continue
      const u = secureUrl(href, 'https://click.justwatch.com')
      if (
        !u ||
        u.searchParams.get('uct_country')?.toLowerCase() !== 'fr' ||
        u.searchParams.has('api_key')
      )
        continue
      const raw = Buffer.from((u.searchParams.get('cx') ?? '').replaceAll(' ', '+'), 'base64').toString(
        'utf8',
      )
      if (raw.includes(key)) continue
      const entries = JSON.parse(raw)?.data
      if (!Array.isArray(entries)) continue
      const get = (name: string) =>
        entries.find((e) => e?.schema?.startsWith('iglu:com.justwatch/' + name + '/'))?.data
      const ref = titleRef.parse(get('title_context'))
      if (ref.objectType !== type || (entity && entity !== ref.jwEntityId)) continue
      const item = context.parse(get('clickout_context'))
      const m = item.monetizationType === 'free_ads' ? 'ads' : item.monetizationType
      if (!Object.hasOwn(offerTypes, m)) continue
      const image = block.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1]
      const icon =
        image &&
        !image.includes(key) &&
        secureUrl(image, 'https://images.justwatch.com')?.pathname.startsWith('/icon/')
          ? image
          : undefined
      const price =
        type === 'movie' &&
        (m === 'rent' || m === 'buy') &&
        item.currency === 'EUR' &&
        item.price &&
        item.price > 0
          ? item.price
          : undefined
      const id = item.providerId + ':' + m
      const old = offers.get(id)
      if (old && (price === undefined || (old.price ?? Infinity) <= price)) continue
      entity = ref.jwEntityId
      offers.set(id, { type: m as WatchOffer['type'], provider: item.provider, href, icon, price })
    } catch {
      /* Ignore incomplete offers without losing the other providers. */
    }
  }
  return { entity, offers: Array.from(offers.values()) }
}

// The widget supplies an entity id. Resolve only its regional attribution link,
// without sending the widget credential or the user's session to another URL.
async function titleLink(entity: string) {
  const response = await json(
    'https://apis.justwatch.com/graphql',
    {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query:
          'query JustWatchTitleLink($id: ID!) { node(id:$id){ id ... on MovieOrShow {content(country: FR,language: "fr"){fullPath}}}}',
        variables: { id: entity },
      }),
    },
    1900,
  )
  const node = response?.data?.node
  const path = node?.content?.fullPath
  if (node?.id === entity && typeof path === 'string' && /^\/fr\/(?:film|serie)\/[^/?#\\]+$/.test(path))
    return 'https://www.justwatch.com' + path
}
export async function whereToWatch(id: string): Promise<WatchOptions | undefined> {
  const match = watchableId.exec(id)
  if (!match || !watchEnabled()) return
  const type = match[1] === 'series' ? 'show' : 'movie'
  const {
    JUSTWATCH_WIDGET_KEY: key,
    JUSTWATCH_IFRAME_KEY: iframe,
    JUSTWATCH_WEBPAGE: webpage,
  } = process.env
  return cached('watch:fr:' + id, 15 * 60 * 1000, async () => {
    const params = new URLSearchParams({
      iframe_key: iframe!,
      api_key: key!,
      object_type: type,
      id: match[2],
      id_type: 'imdb',
      language: 'fr',
      theme: 'dark',
      country: 'fr',
      webpage: webpage!,
    })
    const page = await providerPage('https://widget.justwatch.com/inline_widget?' + params, 5300)
    if (!page) throw Error('Widget unavailable')
    const { entity, offers } = parseWidget(page.html, type, key!)
    if (!entity && !page.html.includes('id="jw-widget"')) throw Error('No widget')
    const link = entity ? await optional(titleLink(entity)) : undefined
    return { country: 'FR' as const, offers, link }
  })
}
