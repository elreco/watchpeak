import { UsersRound } from 'lucide-react'
import type { Rating } from '../../shared/model.ts'
import { voteText } from '../../shared/votes.ts'
import { useLocale } from '../Locale.tsx'

export function VoteCount({
  rating,
  count = rating?.count,
  compact = false,
  icon = false,
}: {
  rating?: Rating
  count?: number
  compact?: boolean
  icon?: boolean
}) {
  const { locale } = useLocale()
  const exact = voteText(count, locale, false, rating)
  if (!exact) return null
  return (
    <span className="voteCount" title={exact}>
      {icon && <UsersRound aria-hidden="true" size={14} />}
      <span aria-hidden="true">{voteText(count, locale, compact, rating, icon)}</span>
      <span className="sr-only">{exact}</span>
    </span>
  )
}
