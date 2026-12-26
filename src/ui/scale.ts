import { ratingTone } from '../../shared/ratingTile.ts'
export { bands } from '../../shared/analytics.ts'
export function scale(value?: number | null) {
  const { level, foreground } = ratingTone(value)
  const fill = level ? 'var(--scale-' + level + ')' : 'var(--unrated)'
  return {
    fill,
    ink: 'var(--' + foreground + ')',
    label: foreground === 'on-dark' ? 'var(--text)' : level ? fill : 'var(--quiet)',
  }
}
