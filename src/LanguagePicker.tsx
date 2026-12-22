import { useLocale } from './Locale.tsx'
import { languages, locales } from '../shared/locale.ts'
import { Choice } from './ui/Choice.tsx'
export function LanguagePicker() {
  const { locale, tr } = useLocale()
  const entries = locales.map((code) => ({ ...languages[code], code }))
  const find = (name: string) => entries.find((l) => l.name === name)!
  return (
    <div className="languagePicker">
      <Choice
        label={tr('Langue')}
        value={languages[locale].name}
        options={entries.map((l) => l.name)}
        renderOption={(name) => {
          const l = find(name)
          return (
            <span className="language" lang={l.tag}>
              <img alt="" width="22" height="16" src={'/flags/' + l.flag + '.svg'} />
              {name}
            </span>
          )
        }}
        onChange={(name) => {
          const next = find(name).code
          try {
            localStorage.setItem('wp.language', next)
          } catch {}
          if (locale === next) return
          const url = new URL(location.href)
          if (next === 'fr') url.searchParams.delete('lang')
          else url.searchParams.set('lang', next)
          location.assign(url)
        }}
      />
    </div>
  )
}
