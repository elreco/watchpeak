import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { allocineIds, allocineUrl } from '../shared/providerLinks.ts'
import { refreshMs } from '../shared/freshness.ts'
import { cached, providerPage } from './network.ts'

// CC0 identifiers only. Keep the table as one compact buffer on the server.
// A complete, delimited key preserves leading zeroes and distinguishes films from series.
const records = gunzipSync(readFileSync(new URL('./allocine.tsv.gz', import.meta.url)), {
  maxOutputLength: 4 * 1024 * 1024,
})
export function frenchId(title: string): number | undefined {
  if (!/^(?:movie|series)-tt\d{7,10}$/.test(title)) return
  if (allocineIds[title]) return allocineIds[title]
  const key = '\n' + title + '\t'
  const start = records.indexOf(key)
  if (start < 0) return
  const offset = start + key.length
  const value = records.toString('ascii', offset, records.indexOf(10, offset))
  if (/^[1-9]\d{0,8}$/.test(value)) return Number(value)
}

// The audience count comes from the title's structured data. reviewCount
// counts written reviews and is never a substitute for ratingCount.
function mainTitle(html: string, url: string, series: boolean) {
  const canonicals = [...html.matchAll(/<link\b[^>]*\brel="canonical"[^>]*\bhref="([^"]+)"/gi)]
  if (canonicals.length !== 1 || canonicals[0][1] !== url) return
  const type = series ? 'TVSeries' : 'Movie'
  let title
  for (const script of html.matchAll(
    /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let json
    try {
      json = JSON.parse(script[1])
    } catch {
      continue
    }
    const graph = json?.['@graph'] ?? [json]
    if (!Array.isArray(graph)) continue
    for (const node of graph) {
      if (node?.['@type'] !== type || node.url !== url) continue
      if (title) return
      title = node
    }
  }
  return title
}

// Keep press scores scoped to the labelled block at the top of the fiche.
// Individual critic reviews and ratings for related titles are also present.
function pressScore(html: string, observedAt: string) {
  const start = html.indexOf('<div class="rating-holder ')
  if (start < 0) return
  const blocks = html
    .slice(start, start + 8192)
    .split('<div class="rating-item">')
    .slice(1, 4)
  const press = blocks.filter((block) => /\brating-title">\s*Presse\s*</.test(block))
  if (press.length !== 1) return
  const row = press[0].split('</span></div>', 1)[0]
  const value = /class="stareval-note">\s*(\d(?:[.,]\d+)?)\s*</.exec(row)
  const n = /class="stareval-review light">\s*(\d+)\s+critiques?\s*(?:<|$)/.exec(row)
  if (value && n) return { score: Number(value[1].replace(',', '.')), count: Number(n[1]), observedAt }
}

export function allocinePage(imdbId: string, series: boolean, allocineId: number) {
  const url = allocineUrl(allocineId, series)
  return cached('allocine-page:' + url, refreshMs, async () => {
    const page = await providerPage(url, 2600)
    if (!page || !Number.isFinite(page.time)) return
    const title = mainTitle(page.html, url, series)
    if (!title) return
    const observedAt = new Date(page.time).toISOString()
    const r = title.aggregateRating
    const audience =
      r?.['@type'] === 'AggregateRating' && r.bestRating === 5
        ? { score: r.ratingValue, count: r.ratingCount, observedAt }
        : undefined
    return {
      imdbId,
      type: series ? 'series' : 'movie',
      allocineId,
      audience,
      press: pressScore(page.html, observedAt),
    }
  })
}
