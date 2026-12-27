import { redirectAnchor } from '../shared/redirects.ts'
import { supportedLocale } from '../shared/locale.ts'
import { devicePreference } from './languagePreference.ts'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { startPWA } from './pwa.ts'
import type { PageData } from '../shared/pages.ts'
import './style.css'
import './votes.css'

const element = document.getElementById('root')!
const page: PageData = JSON.parse(document.getElementById('wp-page')!.textContent!)
startPWA()
const migrated = redirectAnchor(page.path, location.hash)
if (migrated) {
  history.replaceState(history.state, '', migrated)
  document.getElementById(migrated.slice(1))?.scrollIntoView()
}
// A shared localized link always takes precedence over a returning visitor's preference.
const preferred = devicePreference()
const url = new URL(location.href)
if (
  preferred &&
  preferred !== page.locale &&
  !supportedLocale(url.searchParams.get('lang')) &&
  !url.pathname.startsWith('/auth/') &&
  !/(?:code|token|state)=/i.test(url.search + url.hash)
) {
  url.searchParams.set('lang', preferred)
  location.replace(url)
}
const app = <App page={page} />
if (element.hasChildNodes()) hydrateRoot(element, app)
else createRoot(element).render(app)
