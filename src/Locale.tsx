import { createContext, useContext } from 'react'
import { type Locale, translator, localURL, languages } from '../shared/locale.ts'
export const LocaleContext = createContext<Locale>('fr')
export function useLocale() {
  const locale = useContext(LocaleContext)
  return {
    locale,
    tag: languages[locale].tag,
    tr: translator(locale),
    local: (path: string) => localURL(path, locale),
  }
}
