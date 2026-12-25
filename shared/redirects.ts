import { validId, type Kind } from './model.ts'
import { categoryPath, titlePath } from './pages.ts'
import { isMemberPath, memberPath } from './social.ts'

// Bookmarks, links in old posts and OAuth returns all use the same path migration.
// Match complete paths only. Handles, provider names and query values are opaque.
const redirects = new Map([
  ['/index.html', '/'],
  ['/comparer', '/compare'],
  ['/methode', '/methodology'],
  ['/offres', '/pricing'],
  ['/liste', '/watchlist'],
  ['/espace', '/workspace'],
  ['/vote', '/poll'],
  ['/communaute', '/community'],
  ['/mon-profil', '/profile'],
])
const categories: Record<string, Kind> = {
  series: 'series',
  films: 'movie',
  jeux: 'game',
  animes: 'anime',
}
for (const ranked of [false, true]) {
  const section = ranked ? '/classements' : '/explorer'
  redirects.set(section, categoryPath('series', ranked))
  redirects.set(ranked ? '/rankings' : '/explore', categoryPath('series', ranked))
  for (const [slug, kind] of Object.entries(categories)) {
    redirects.set(section + '/' + slug, categoryPath(kind, ranked))
  }
}

export function redirectPath(raw: string) {
  if (!raw.startsWith('/') || raw.includes('//') || raw.includes('\\')) return
  const path = /^\/[a-zA-Z0-9_/-]+\/$/.test(raw) ? raw.slice(0, -1) : raw
  const target = redirects.get(path)
  if (target) return target
  if (path.startsWith('/titre/')) {
    const id = path.slice('/titre/'.length)
    if (validId.test(id)) return titlePath({ id })
  }
  if (path.startsWith('/membre/')) {
    const profile = memberPath(path.slice('/membre/'.length))
    if (isMemberPath(profile)) return profile
  }
  return path !== raw ? path : undefined
}

// Fragments never reach the HTTP server. Only migrate known page anchors.
export function redirectAnchor(path: string, hash: string) {
  if (path === '/' && hash === '#tendances') return '#trending'
  if (path === '/' && hash === '#bilan-plus') return '#plus-overview'
  if (path === '/pricing' && hash === '#comparatif') return '#comparison'
}
