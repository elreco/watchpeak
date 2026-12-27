import { discussionRoute, isSocialPath } from './social.ts'
import { comparisonPath, comparisonState } from './compare.ts'
import { placement, plans, pollId } from './plans.ts'
import { redirectPath } from './redirects.ts'
import { pageKind, personIdFromPath, titleIdFromPath } from './pages.ts'
import { supportedLocale, localURL } from './locale.ts'
import { scope } from './share.ts'

// Keep only known public routes and display preferences across an OAuth round trip.
export function returnPathAfterLogin(raw: string | null) {
  if (!raw?.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/'
  const [requested, query] = raw.split('#', 1)[0].split('?', 2)
  const path = redirectPath(requested) ?? requested
  const title = titleIdFromPath(path)
  if (
    !title &&
    !personIdFromPath(path) &&
    !isSocialPath(path) &&
    !pageKind(path) &&
    ![
      '/',
      '/watchlist',
      '/compare',
      '/methodology',
      '/api',
      '/pricing',
      '/install',
      '/workspace',
      '/studio',
      '/poll',
    ].includes(path)
  )
    return '/'
  const params = new URLSearchParams(query)
  if (path === '/profile' && raw.split('#')[1] === 'avatar')
    return localURL('/profile#avatar', supportedLocale(params.get('lang')))
  if (path === '/compare')
    return localURL(comparisonPath(comparisonState(params)), supportedLocale(params.get('lang')))
  if (path === '/workspace' && raw.split('#')[1] === 'studio')
    return localURL('/workspace#studio', supportedLocale(params.get('lang')))
  if (path === '/pricing') {
    const entry = placement(params.get('from'))
    const plan = plans.find((p) => p.tier === params.get('plan'))
    if (plan)
      return localURL(
        '/pricing?plan=' +
          plan.tier +
          (plan.tier === 'plus' && params.get('cycle') === 'year' ? '&cycle=year' : '') +
          (entry === 'pricing' ? '' : '&from=' + entry) +
          '#' +
          plan.tier,
        supportedLocale(params.get('lang')),
      )
  }
  if (path === '/poll') {
    const id = params.get('id')
    return id && pollId.test(id) ? localURL('/poll?id=' + id, supportedLocale(params.get('lang'))) : '/'
  }
  const hash = '#' + raw.split('#')[1]
  return localURL(
    path + (title ? scope(params).query : '') + (title && discussionRoute(hash) ? hash : ''),
    supportedLocale(params.get('lang')),
  )
}
