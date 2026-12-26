import { band } from './analytics.ts'

// CSS and the canvas/SVG renderers must choose ink from the same rounded score.
const ratingInk = {
  'on-dark': '#ffffff',
  'on-light': '#071620',
  muted: '#b6bdcc',
}
export function tileDimensions(side: number) {
  return { radius: side * 0.15, valueSize: side * 0.46 }
}

export function ratingTone(value?: number | null) {
  const match = band(value)
  const level = match?.[1] ?? 0
  const foreground = !level ? 'muted' : level >= 2 && level <= 4 ? 'on-dark' : 'on-light'
  return {
    level,
    foreground,
    fill: match?.[3] ?? '#282d38',
    ink: ratingInk[foreground],
  }
}
