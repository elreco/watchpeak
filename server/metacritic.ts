import { refreshMs } from '../shared/freshness.ts'
import { validCount } from '../shared/model.ts'
import { metacriticUrl } from '../shared/providerLinks.ts'
import { cached, dated, providerPage } from './network.ts'

// appdetails.metacritic.score is the press Metascore. Use only the game
// reference, never that number, a guessed name or a third-party ratings feed.
export function steamMetacriticSlug(game?: { type?: string; metacritic?: { url?: string } }) {
  const url = game?.metacritic?.url
  if (game?.type !== 'game' || typeof url !== 'string' || url.length > 1024) return
  const slug =
    /^https?:\/\/(?:www\.)?metacritic\.com\/game\/(?:pc\/)?([a-z0-9-]+)\/?(?:\?[^#\s]*)?$/.exec(url)?.[1]
  if (!slug || !metacriticUrl(slug) || slug === 'pc') return
  if (new URL(url).searchParams.getAll('platform').some((p) => p !== 'pc')) return
  return slug
}

export function pcUserScore(html: string, slug: string) {
  const url = metacriticUrl(slug)
  if (!url) return
  const canonical = [...html.matchAll(/<link\b[^>]*\brel="canonical"[^>]*\bhref="([^"]+)"/gi)]
  // The canonical omits the query for titles whose default platform is PC.
  if (canonical.length !== 1 || ![url, url.split('?')[0]].includes(canonical[0][1])) return
  const marker = 'data-testid="score-card-overview"'
  const start = html.indexOf(marker)
  if (start < 0 || html.lastIndexOf(marker) !== start) return
  const visible = /aria-label="User score (\d{1,2}(?:\.\d+)?) out of 10"/.exec(
    html.slice(start, start + 1500),
  )
  if (!visible) return

  // Nuxt stores a flat JSON table with integer references. Dereference only
  // the platform-specific aggregate, never evaluate scripts or cache reviews.
  const scripts = [...html.matchAll(/<script\b[^>]*\bid="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/gi)]
  if (scripts.length !== 1) return
  let data: unknown
  try {
    data = JSON.parse(scripts[0][1])
  } catch {
    return
  }
  if (!Array.isArray(data)) return
  const pool: unknown[] = data
  const read = (index: unknown) =>
    typeof index === 'number' && Number.isSafeInteger(index) && index >= 0 ? pool[index] : undefined
  const { pathname, search } = new URL(url)
  let result
  for (const item of pool) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const row = item as Record<string, unknown>
    if (read(row.url) !== pathname + search || read(row.max) !== 10) continue
    const score = read(row.score)
    const count = read(row.reviewCount)
    const buckets = [row.positiveCount, row.neutralCount, row.negativeCount].map(read)
    if (
      result ||
      typeof score !== 'number' ||
      score !== Number(visible[1]) ||
      score < 0 ||
      score > 10 ||
      !validCount(count) ||
      !buckets.every((n): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) ||
      buckets.reduce((a, b) => a + b, 0) !== count
    )
      return
    result = { url, score, count }
  }
  return result
}

export async function metacriticGame(slug?: string) {
  if (!slug || process.env.METACRITIC_DIRECT !== '1') return
  const url = metacriticUrl(slug)
  if (!url) return
  return cached('metacritic-pc:' + slug, refreshMs, async () => {
    const page = await providerPage(url, 3200)
    if (!page || !(page.time > 0 && page.time <= Date.now() + 30000)) return
    return dated(pcUserScore(page.html, slug), page.time)
  })
}
