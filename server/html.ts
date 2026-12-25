import { isSocialPath } from '../shared/social.ts'
import { refreshMs } from '../shared/freshness.ts'
import { comparisonIds, duelPath } from '../shared/compare.ts'
import { language, languages, localTitle } from '../shared/locale.ts'
import { setTimeout, clearTimeout } from 'node:timers'
import { type PageData, pageKind, otherPaths, categoryPath, frontIDs } from '../shared/pages.ts'
import { validId, mergeCommunity } from '../shared/model.ts'
import { scope } from '../shared/share.ts'
import { detail, selection } from './catalog.ts'
import { config, community } from './community.ts'
import { directory, remember, editorial, standing } from './directory.ts'
import { cacheTime, optional } from './network.ts'
import { pageHead, serialized } from './seo.ts'
import { trending } from './trending.ts'

// Stop delaying HTML when a provider is slow. The shared request may finish and populate the cache.
async function within<T>(request: Promise<T>, limit: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      request,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), limit)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export function redirectPath(path: string) {
  if (path === '/index.html') return '/'
  if (path === '/explorer' || path === '/classements')
    return categoryPath('series', path === '/classements')
  if (/^\/[a-z0-9/-]+\/$/.test(path) && !path.includes('//')) return path.slice(0, -1)
}

export async function resolvePage(
  path: string,
  origin: string,
  params: URLSearchParams,
  readDetail = detail,
): Promise<PageData> {
  const page = await resolveContent(path, origin, params, readDetail)
  return {
    ...page,
    title: page.title ? localTitle(page.title, page.locale) : undefined,
    selection: page.selection.map((t) => localTitle(t, page.locale)),
  }
}
async function resolveContent(
  path: string,
  origin: string,
  params: URLSearchParams,
  readDetail: typeof detail,
): Promise<PageData> {
  const base: PageData = {
    path,
    origin,
    locale: language(params.get('lang')),
    status: 200,
    query: '',
    config,
    selection: [],
  }
  if (path === '/comparer') {
    const ids = comparisonIds(params)
    return { ...base, selection: directory(), query: duelPath(...ids).split('?')[1] }
  }
  if (path === '/') {
    const cached = directory()
    const lead = cached.find((t) => t.id === frontIDs[0])
    const [popular] = await Promise.all([
      within(optional(trending()), 650),
      lead && (lead.cached || Date.now() - Date.parse(lead.fetchedAt) >= refreshMs)
        ? within(optional(standing(lead.id)), 650)
        : undefined,
    ])
    return { ...base, editorial, selection: directory(), trending: popular }
  }
  const kind = pageKind(path)
  if (kind) {
    const initial = directory().filter((t) => t.kind === kind)
    if (path.startsWith('/classements/') && !initial.some((t) => t.ratings.length)) {
      await within(optional(standing(initial[0].id)), 3300)
    }
    return { ...base, selection: directory().filter((t) => t.kind === kind) }
  }
  if (
    isSocialPath(path) ||
    path === '/offres' ||
    path === '/api' ||
    path === '/methode' ||
    otherPaths.includes(path)
  )
    return { ...base, selection: directory().slice(0, 6) }
  const id = path.startsWith('/titre/') ? path.slice(7) : ''
  if (!validId.test(id)) return { ...base, path: '/404', status: 404 }
  const [item, votes] = await Promise.all([within(readDetail(id), 8500), optional(community(id))])
  const fallback = selection().find((s) => s.id === id)
  const title = item ?? (fallback ? { ...fallback, cached: true } : undefined)
  if (!title) return { ...base, status: 503 }
  const complete = mergeCommunity(title, votes ?? [])
  if (!title.imdbDaily?.personal) remember(complete)
  return {
    ...base,
    title,
    community: votes,
    communityAt: cacheTime(votes),
    query: scope(params, complete).query,
    selection: directory()
      .filter((t) => t.kind === title.kind && t.id !== id)
      .slice(0, 6),
  }
}
export function htmlPage(template: string, page: PageData, markup: string) {
  const html = template
    .replace('<html lang="fr">', '<html lang="' + languages[page.locale ?? 'fr'].tag + '">')
    .replace('<!--page-head-->', () => pageHead(page))
  return html
    .replace('<!--app-shell-->', () => markup)
    .replace(
      '<!--page-data-->',
      () => '<script type="application/json" id="wp-page">' + serialized(page) + '</script>',
    )
}
