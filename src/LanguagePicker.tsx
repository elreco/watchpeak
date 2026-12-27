import { useLocale } from './Locale.tsx'
import { languages, locales } from '../shared/locale.ts'
import { Choice } from './ui/Choice.tsx'
import { rememberLocale } from './languagePreference.ts'
export function LanguagePicker() {
  const { locale, tr } = useLocale()
  const automatic = tr('Langue du navigateur')
  const entries = locales.map((code) => ({ ...languages[code], code }))
  const find = (name: string) => entries.find((l) => l.name === name)!
  return (
    <div className="languagePicker">
      <Choice
        label={tr('Langue')}
        value={languages[locale].name}
        options={[automatic, ...entries.map((l) => l.name)]}
        renderOption={(name) => {
          if (name === automatic) return automatic
          const l = find(name)
          return (
            <span className="language" lang={l.tag}>
              <img alt="" width="22" height="16" src={'/flags/' + l.flag + '.svg'} />
              {name}
            </span>
          )
        }}
        onChange={(name) => {
          const next = name === automatic ? undefined : find(name).code
          rememberLocale(next)
          const url = new URL(location.href)
          if (next) url.searchParams.set('lang', next)
          else url.searchParams.delete('lang')
          if (url.href !== location.href) location.assign(url)
          else if (!next) location.reload()
        }}
      />
    </div>
  )
}
