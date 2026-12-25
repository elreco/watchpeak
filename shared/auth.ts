import { discussionRoute, isSocialPath } from './social.ts'
import { comparisonIds, duelPath } from './compare.ts'
import { placement, plans, pollId } from './plans.ts'
import { validId } from './model.ts'
import { pageKind } from './pages.ts'
import { language, localURL } from './locale.ts'
import { scope } from './share.ts'

// Keep only known public routes and display preferences across an OAuth round trip.
export function returnPathAfterLogin(raw: string | null) {
  if (!raw?.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/'
  const [path, query] = raw.split('#', 1)[0].split('?', 2)
  const title = path.startsWith('/titre/') && validId.test(path.slice(7))
  if (
    !title &&
    !isSocialPath(path) &&
    !pageKind(path) &&
    !['/', '/liste', '/comparer', '/methode', '/api', '/offres', '/espace', '/vote'].includes(path)
  )
    return '/'
  const params = new URLSearchParams(query)
  if (path === '/comparer')
    return localURL(duelPath(...comparisonIds(params)), language(params.get('lang')))
  if (path === '/espace' && raw.split('#')[1] === 'studio')
    return localURL('/espace#studio', language(params.get('lang')))
  if (path === '/offres') {
    const entry = placement(params.get('from'))
    const plan = plans.find((p) => p.tier === params.get('plan'))
    if (plan)
      return localURL(
        '/offres?plan=' +
          plan.tier +
          (plan.tier === 'plus' && params.get('cycle') === 'year' ? '&cycle=year' : '') +
          (entry === 'pricing' ? '' : '&from=' + entry) +
          '#' +
          plan.tier,
        language(params.get('lang')),
      )
  }
  if (path === '/vote') {
    const id = params.get('id')
    return id && pollId.test(id) ? localURL('/vote?id=' + id, language(params.get('lang'))) : '/'
  }
  const hash = '#' + raw.split('#')[1]
  return localURL(
    path + (title ? scope(params).query : '') + (title && discussionRoute(hash) ? hash : ''),
    language(params.get('lang')),
  )
}
