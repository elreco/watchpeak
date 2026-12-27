import { redirectAnchor } from '../shared/redirects.ts'
import { language, localURL } from '../shared/locale.ts'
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
if (!location.search && page.path === '/' && page.locale === 'fr') {
  try {
    const preferred = language(localStorage.getItem('wp.language'))
    if (preferred !== 'fr') location.replace(localURL('/', preferred) + location.hash)
  } catch {}
}
const app = <App page={page} />
if (element.hasChildNodes()) hydrateRoot(element, app)
else createRoot(element).render(app)
