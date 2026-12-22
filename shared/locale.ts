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
export const language = (value: unknown): Locale =>
  typeof value === 'string' && Object.hasOwn(languages, value) ? (value as Locale) : 'fr'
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
export function localURL(path: string, locale: Locale = 'fr') {
  if (locale === 'fr' || !/^\/(?!\/)/.test(path) || /^\/(?:auth|ui|v1|mcp)\//.test(path)) return path
  const [before, hash] = path.split('#', 2)
  return before + (before.includes('?') ? '&' : '?') + 'lang=' + locale + (hash ? '#' + hash : '')
}
