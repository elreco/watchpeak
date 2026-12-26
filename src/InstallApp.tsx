import { useId, useState, useSyncExternalStore } from 'react'
import { ChevronDown, Download } from 'lucide-react'
import { useLocale } from './Locale.tsx'

interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// The browser may offer installation before React hydrates or the mobile menu opens.
let offer: InstallEvent | 'ios' | null = null
const listeners = new Set<() => void>()
function update(next: typeof offer) {
  offer = next
  for (const notify of listeners) notify()
}
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

if (typeof window !== 'undefined' && window.isSecureContext) {
  const standalone = window.matchMedia('(display-mode: standalone)')
  const installed = () => standalone.matches || ('standalone' in navigator && navigator.standalone)
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios && !installed()) offer = 'ios'
  window.addEventListener('beforeinstallprompt', (event) => {
    if (installed()) return
    event.preventDefault()
    update(event as InstallEvent)
  })
  window.addEventListener('appinstalled', () => update(null))
  standalone.addEventListener('change', () => {
    if (installed()) update(null)
  })
}

export function InstallApp() {
  const { tr } = useLocale()
  const current = useSyncExternalStore(
    subscribe,
    () => offer,
    () => null,
  )
  const [expanded, expand] = useState(false)
  const id = useId()
  if (!current) return null
  async function install() {
    if (current === 'ios') return expand(!expanded)
    if (!current || current !== offer) return
    update(null)
    try {
      await current.prompt()
    } catch {
      // The browser may revoke the one-use prompt before the click.
    }
  }
  return (
    <div className="installApp">
      <button
        type="button"
        onClick={install}
        aria-expanded={current === 'ios' ? expanded : undefined}
        aria-controls={current === 'ios' ? id : undefined}
      >
        <Download aria-hidden="true" />
        <span>{tr('Installer Watch Peak')}</span>
        {current === 'ios' && <ChevronDown aria-hidden="true" />}
      </button>
      {current === 'ios' && (
        <p id={id} hidden={!expanded}>
          {tr('Dans Safari, touchez Partager, puis « Sur l’écran d’accueil » et « Ajouter ».')}
        </p>
      )}
    </div>
  )
}
