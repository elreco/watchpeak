import { savedLocale, supportedLocale, type Locale } from '../shared/locale.ts'

export function rememberLocale(locale?: Locale) {
  try {
    if (locale) localStorage.setItem('wp.language', locale)
    else localStorage.removeItem('wp.language')
  } catch {}
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `wp_lang=${locale ?? ''}; Path=/; Max-Age=${locale ? 31536000 : 0}; SameSite=Lax${secure}`
  } catch {}
}

export function devicePreference() {
  try {
    const cookie = savedLocale(document.cookie)
    if (cookie) return cookie
  } catch {}
  try {
    // Older versions only persisted a deliberate selection in local storage.
    const previous = supportedLocale(localStorage.getItem('wp.language'))
    if (previous) rememberLocale(previous)
    return previous
  } catch {
    return undefined
  }
}
