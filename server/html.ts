import { isSocialPath } from '../shared/social.ts'
import { spotlightTrends } from '../shared/trends.ts'
import { comparisonPath, comparisonState } from '../shared/compare.ts'
import { fallbackLocale, language, languages, localTitle, localURL } from '../shared/locale.ts'
import { setTimeout, clearTimeout } from 'node:timers'
import {
  type PageData,
  pageKind,
  otherPaths,
  personIdFromPath,
  titleIdFromPath,
  frontIDs,
} from '../shared/pages.ts'
import { mergeCommunity } from '../shared/model.ts'
import { scope } from '../shared/share.ts'
import { detail, selection } from './catalog.ts'
import { watchEnabled } from './whereToWatch.ts'
import { config, community } from './community.ts'
import { directory, remember, editorial, standing } from './directory.ts'
import { cacheTime, optional } from './network.ts'
import { pageHead, serialized } from './seo.ts'
import { readPerson } from './people.ts'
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
export { redirectPath } from '../shared/redirects.ts'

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
  if (path === '/compare') {
    const comparison = comparisonState(params)
    return { ...base, selection: directory(), query: comparisonPath(comparison).split('?')[1] }
  }
  if (path === '/install') return base
  if (path === '/') {
    const deadline = Date.now() + 650
    const popular = await within(optional(trending()), 650)
    const first = popular && spotlightTrends(popular)[0]
    // Keep the entire first paint within one budget, including the first score strip.
    const lead = await within(
      optional(standing(first?.id ?? frontIDs[0])),
      Math.max(0, deadline - Date.now()),
    )
    return { ...base, editorial, selection: directory(), trending: popular && { ...popular, lead } }
  }
  const kind = pageKind(path)
  if (kind) {
    const initial = directory().filter((t) => t.kind === kind)
    if (path.startsWith('/rankings/') && !initial.some((t) => t.ratings.length)) {
      await within(optional(standing(initial[0].id)), 3300)
    }
    return { ...base, selection: directory().filter((t) => t.kind === kind) }
  }
  if (
    isSocialPath(path) ||
    path === '/pricing' ||
    path === '/api' ||
    path === '/methodology' ||
    otherPaths.includes(path)
  )
    return { ...base, selection: directory().slice(0, 6) }
  const person = personIdFromPath(path)
  if (person) {
    try {
      const data = await readPerson(person, base.locale)
      return data ? { ...base, person: data } : { ...base, path: '/404', status: 404 }
    } catch {
      return { ...base, status: 503 }
    }
  }
  const id = titleIdFromPath(path)
  if (!id) return { ...base, path: '/404', status: 404 }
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
    watchEnabled: watchEnabled() && !title.imdbDaily?.personal,
    communityAt: cacheTime(votes),
    query: scope(params, complete).query,
    selection: directory()
      .filter((t) => t.kind === title.kind && t.id !== id)
      .slice(0, 6),
  }
}
export function htmlPage(template: string, page: PageData, markup: string) {
  const html = template
    .replace('<html lang="fr">', '<html lang="' + languages[page.locale ?? fallbackLocale].tag + '">')
    .replace(
      '<!--page-head-->',
      () =>
        '<link rel="manifest" href="' +
        localURL('/manifest.webmanifest', page.locale) +
        '" />\n' +
        pageHead(page),
    )
  return html
    .replace('<!--app-shell-->', () => markup)
    .replace(
      '<!--page-data-->',
      () => '<script type="application/json" id="wp-page">' + serialized(page) + '</script>',
    )
}
