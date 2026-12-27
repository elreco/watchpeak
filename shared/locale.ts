import messages from './messages.json' with { type: 'json' }
// Translation columns in messages.json follow this order, starting with English.
export const languages = {
  fr: { name: 'Français', flag: 'fr', tag: 'fr-FR' },
  en: { name: 'English', flag: 'gb', tag: 'en-GB' },
  es: { name: 'Español', flag: 'es', tag: 'es-ES' },
  de: { name: 'Deutsch', flag: 'de', tag: 'de-DE' },
  it: { name: 'Italiano', flag: 'it', tag: 'it-IT' },
  pt: { name: 'Português (Brasil)', flag: 'br', tag: 'pt-BR' },
} as const
export type Locale = keyof typeof languages
export const locales = Object.keys(languages) as Locale[]
export const fallbackLocale: Locale = 'en'
export function supportedLocale(value: unknown): Locale | undefined {
  if (typeof value !== 'string' || value.length > 64) return
  const code = /^([a-z]{2})(?:-[a-z0-9]{1,8})*$/i.exec(value.trim())?.[1].toLowerCase()
  return code && Object.hasOwn(languages, code) ? (code as Locale) : undefined
}
export const language = (value: unknown): Locale => supportedLocale(value) ?? fallbackLocale

export function preferredLocale(header = ''): Locale {
  const weights = new Map<Locale, number>()
  let wildcard = 0
  for (const range of header.split(',', 64)) {
    const m =
      /^\s*([a-z0-9-]+|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?|\.\d{1,3}))?\s*$/i.exec(
        range,
      )
    if (!m) continue
    const locale = supportedLocale(m[1])
    const weight = Number(m[2] ?? 1)
    if (m[1] === '*') wildcard = weight
    if (locale && weight > (weights.get(locale) ?? -1)) weights.set(locale, weight)
  }
  // Explicit ranges win ties in browser order. A wildcard only covers unlisted languages.
  let best = fallbackLocale
  let quality = 0
  for (const [locale, weight] of weights) {
    if (weight > quality) {
      best = locale
      quality = weight
    }
  }
  if (wildcard > quality) return [fallbackLocale, ...locales].find((l) => !weights.has(l)) ?? best
  return best
}

export const savedLocale = (cookie = '') =>
  supportedLocale(/(?:^|;\s*)wp_lang=([^;]*)/.exec(cookie)?.[1])

export function resolveLocale(explicit: unknown, cookie?: string, accept?: string) {
  return supportedLocale(explicit) ?? savedLocale(cookie) ?? preferredLocale(accept)
}
const dictionary: Record<string, string[]> = messages
export function translator(locale: Locale = 'fr') {
  const index = locales.indexOf(locale) - 1
  function tr(s: string): string {
    if (!s || locale === 'fr') return s
    const result = Object.hasOwn(dictionary, s) ? dictionary[s][index] : undefined
    if (result) return result
    if (/^Saison [0-9]+$/.test(s)) return tr('Saison') + s.slice(6)
    return s
  }
  return tr
}
export function localTitle<T extends { name: string; originalName?: string }>(
  item: T,
  locale: Locale = 'fr',
): T {
  return locale !== 'fr' && item.originalName ? { ...item, name: item.originalName } : item
}
export function localURL(path: string, locale?: Locale) {
  if (!locale || !/^\/(?!\/)/.test(path) || /^\/(?:auth|ui|v1|mcp)\//.test(path)) return path
  const before = path.split('#', 1)[0]
  const hash = path.slice(before.length)
  if (/[?&]lang=/.test(before)) {
    const [base, query] = before.split('?', 2)
    const params = new URLSearchParams(query)
    params.set('lang', locale)
    return base + '?' + params + hash
  }
  return before + (before.includes('?') ? '&' : '?') + 'lang=' + locale + hash
}
