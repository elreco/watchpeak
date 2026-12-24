import { band } from '../../shared/analytics.ts'
export { bands } from '../../shared/analytics.ts'
export function scale(value?: number | null) {
  const level = band(value)?.[1] ?? 0
  const dark = level >= 2 && level <= 4
  const fill = level ? 'var(--scale-' + level + ')' : 'var(--unrated)'
  return {
    fill,
    ink: !level ? 'var(--muted)' : dark ? 'var(--on-dark)' : 'var(--on-light)',
    label: dark ? 'var(--text)' : level ? fill : 'var(--quiet)',
  }
}
