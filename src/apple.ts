import type { Locale } from '../shared/locale.ts'

// Apple's popup returns an ID token. Only the active Supabase project validates it
// and creates a Watch Peak session. No Apple signing key is needed in this flow.
type AppleConfig = {
  clientId: string
  redirectURI: string
  scope: 'email'
  usePopup: true
  state: string
  nonce: string
}
export type AppleAuth = {
  init(config: AppleConfig): void
  signIn(): Promise<{ authorization?: { id_token?: string; state?: string } }>
}
const languages = { fr: 'fr_FR', en: 'en_US', es: 'es_ES', de: 'de_DE', it: 'it_IT', pt: 'pt_BR' }
let pending: Promise<AppleAuth> | undefined

export function loadApple(locale: Locale) {
  if (pending) return pending
  const sdk = new Promise<AppleAuth>((resolve, reject) => {
    const script = document.createElement('script')
    const timeout = setTimeout(fail, 10000)
    function fail() {
      clearTimeout(timeout)
      script.remove()
      reject(new Error('Apple SDK unavailable'))
    }
    script.src =
      'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/' +
      languages[locale] +
      '/appleid.auth.js'
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.onerror = fail
    script.onload = () => {
      const apple = (window as Window & { AppleID?: { auth: AppleAuth } }).AppleID
      if (!apple?.auth) return fail()
      clearTimeout(timeout)
      resolve(apple.auth)
    }
    document.head.appendChild(script)
  })
  pending = sdk.catch((error) => {
    pending = undefined
    throw error
  })
  return pending
}

// Prepare before the click so signIn opens synchronously inside a user gesture.
export async function prepareApple(auth: AppleAuth, clientId: string, origin: string) {
  const site = new URL(origin)
  if (site.protocol !== 'https:' || site.origin !== origin || !/^[a-zA-Z0-9.-]+$/.test(clientId))
    throw new Error('Invalid Apple sign-in configuration')
  const state = crypto.randomUUID()
  const nonce = crypto.randomUUID()
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce))
  const hashed = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  let used = false
  return async () => {
    if (used) throw new Error('Apple sign-in already attempted')
    used = true
    auth.init({
      clientId,
      redirectURI: site.origin + '/auth/callback',
      scope: 'email',
      usePopup: true,
      state,
      nonce: hashed,
    })
    const { authorization } = await auth.signIn()
    if (!authorization?.id_token || authorization.state !== state)
      throw new Error('Invalid Apple response')
    return { provider: 'apple' as const, token: authorization.id_token, nonce }
  }
}
