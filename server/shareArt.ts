import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import type { Title } from '../shared/model.ts'
import { home } from '../shared/model.ts'
import { optional } from './network.ts'

// Never accept a URL from a share link. Only the title adapters select artwork.
const hosts = new Set([
  'static.tvmaze.com',
  'image.tmdb.org',
  's4.anilist.co',
  's.anilist.co',
  'media.kitsu.app',
  'media.kitsu.io',
  'cdn.myanimelist.net',
  'cdn.akamai.steamstatic.com',
  'shared.akamai.steamstatic.com',
  'shared.fastly.steamstatic.com',
  'cdn.cloudflare.steamstatic.com',
  'shared.cloudflare.steamstatic.com',
  'shared.steamstatic.com',
  'steamcdn-a.akamaihd.net',
])
export function artworkUrl(value: string) {
  try {
    const url = new URL(value)
    if (
      url.protocol === 'https:' &&
      hosts.has(url.hostname) &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      /\.(?:png|webp|jpe?g)$/i.test(url.pathname)
    )
      return url
  } catch {}
}
const maxBytes = 5 * 1024 * 1024
async function download(url: URL) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(4800),
    redirect: 'error',
    headers: { Accept: 'image/jpeg,image/png,image/webp' },
  })
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(?:png|jpeg|webp)\b/i.test(response.headers.get('content-type') ?? '') ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    await response.body?.cancel()
    throw Error('Image indisponible')
  }
  const chunks: Uint8Array[] = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > maxBytes) throw Error('Image trop volumineuse')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
const cache = new Map<string, { until: number; image: Promise<string> }>()
sharp.cache(false)
sharp.concurrency(1)
// Keep native memory bounded on small Fly machines. Share pending downloads.
const waiting: Array<() => void> = []
let reading = 0
async function artwork(id: string, path: string | undefined, poster: boolean) {
  if (!path) return
  const local = id === home && path === '/breaking-bad.jpg'
  const url = artworkUrl(path)
  if (!url && !local) return
  const key = (poster ? 'p' : 'b') + path
  const hit = cache.get(key)
  if (hit && hit.until > Date.now()) return hit.image
  if (waiting.length >= 6) return
  if (cache.size >= 24) cache.delete(cache.keys().next().value!)
  async function load() {
    if (reading >= 2) await new Promise<void>((resolve) => waiting.push(resolve))
    reading++
    try {
      const bytes = local
        ? await readFile(new URL('../dist/breaking-bad.jpg', import.meta.url)).catch(() =>
            readFile(new URL('../public/breaking-bad.jpg', import.meta.url)),
          )
        : await download(url!)
      const raster = sharp(bytes, { limitInputPixels: 16_000_000, failOn: 'error' })
      const meta = await raster.metadata()
      if (!['png', 'jpeg', 'webp'].includes(meta.format)) throw Error('Format indisponible')
      const wide = poster && meta.width > meta.height
      const result = await raster
        .rotate()
        .resize(
          wide
            ? { width: 440, height: 652, fit: 'contain', background: '#191c2b' }
            : {
                width: poster ? 510 : 1440,
                height: poster ? 720 : 900,
                fit: 'inside',
                withoutEnlargement: true,
              },
        )
        .jpeg({ quality: 86, mozjpeg: false })
        .toBuffer()
      return 'data:image/jpeg;base64,' + result.toString('base64')
    } finally {
      reading--
      waiting.shift()?.()
    }
  }
  const image = load()
  cache.set(key, { until: Date.now() + 30 * 60000, image })
  image.catch(() => {
    if (cache.get(key)?.image === image) cache.delete(key)
  })
  return image
}
export async function shareArt(title: Pick<Title, 'id' | 'poster' | 'background' | 'kind'>) {
  // Prefer a vertical cover for games. Some Steam catalogues only supply a wide header.
  const steam = title.kind === 'game' && /^game-\d+$/.test(title.id)
  const cover = steam
    ? 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/' +
      title.id.slice(5) +
      '/library_600x900.jpg'
    : title.poster
  const [banner, poster] = await Promise.all([
    optional(artwork(title.id, title.background ?? (steam ? title.poster : undefined), false)),
    optional(artwork(title.id, cover, true)),
  ])
  return {
    banner,
    poster: poster ?? (steam ? await optional(artwork(title.id, title.poster, true)) : undefined),
  }
}
