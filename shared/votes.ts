import { languages, translator, type Locale } from './locale.ts'
import { isPress, validCount, type Rating } from './model.ts'

const formatters = new Map<string, Intl.NumberFormat>()
export function voteText(
  count: number | undefined,
  locale: Locale,
  compact = false,
  rating?: Rating,
  numberOnly = false,
) {
  if (!validCount(count)) return ''
  const short = compact && count >= 10000
  const key = locale + (short ? 'short' : '')
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(
      languages[locale].tag,
      short ? { notation: 'compact', maximumFractionDigits: 1 } : undefined,
    )
    formatters.set(key, formatter)
  }
  const value = formatter.format(count)
  if (numberOnly) return value
  const unit = rating?.positive
    ? count === 1
      ? 'avis publié'
      : 'avis'
    : rating && isPress(rating)
      ? count === 1
        ? 'critique'
        : 'critiques'
      : count === 1
        ? 'note'
        : 'notes'
  return value + ' ' + translator(locale)(unit)
}
