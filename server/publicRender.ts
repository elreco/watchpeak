import { language } from '../shared/locale.ts'
import { titleIdFromPath } from '../shared/pages.ts'

export function publicPageKey(path: string, params: URLSearchParams) {
  if (path !== '/' && !titleIdFromPath(path)) return
  if (params.size && (params.size !== 1 || !params.has('lang'))) return
  return path + '|' + language(params.get('lang'))
}

type Rendered = { status: number; public: boolean; html: string; language: string }
const pages = new Map<string, { until: number; result: Promise<Rendered> }>()

// Share the first render in a burst, including its provider requests.
// Keep only small public HTML responses, never the underlying page objects.
export async function publicRender(key: string | undefined, render: () => Promise<Rendered>) {
  if (!key) return render()
  const existing = pages.get(key)
  if (existing && existing.until > Date.now()) return existing.result
  pages.delete(key)
  if (pages.size >= 24) pages.delete(pages.keys().next().value!)
  const entry = { until: Date.now() + 20000, result: render() }
  pages.set(key, entry)
  let keep = false
  try {
    const page = await entry.result
    keep = page.public && page.status === 200 && Buffer.byteLength(page.html) <= 512 * 1024
    return page
  } finally {
    if (!keep && pages.get(key) === entry) pages.delete(key)
  }
}
