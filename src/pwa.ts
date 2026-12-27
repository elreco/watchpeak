import { useSyncExternalStore } from 'react'

type Prompt = Event & {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
type InstallState = { installed: boolean; prompt?: Prompt }
const initial: InstallState = { installed: false }
let state = initial
const listeners = new Set<() => void>()
function update(next: InstallState) {
  state = next
  for (const notify of listeners) notify()
}
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}
export function useInstall() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  )
}

export function startPWA() {
  const display = window.matchMedia('(display-mode: standalone)')
  const installed = () =>
    display.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  const onDisplay = () => {
    document.documentElement.toggleAttribute('data-standalone', installed())
    update({ installed: installed() })
  }
  onDisplay()
  display.addEventListener('change', onDisplay)
  // Capture before the install screen mounts. A dismissed prompt cannot be reused.
  window.addEventListener('beforeinstallprompt', (event) => {
    if (installed()) return
    event.preventDefault()
    update({ installed: false, prompt: event as Prompt })
  })
  window.addEventListener('appinstalled', () => update({ installed: true }))
  if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
    // Registration failures should never delay a normal visit.
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {})
  }
}

export async function requestInstall() {
  const prompt = state.prompt
  if (!prompt) return
  update({ installed: false })
  await prompt.prompt()
  return (await prompt.userChoice).outcome
}
