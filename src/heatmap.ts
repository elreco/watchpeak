// Some feeds use absolute episode numbers. Keep small gaps, never allocate
// hundreds of blank columns before the first episode of a later season.
export function episodeColumns(episodes: number[]) {
  const size = Math.max(...episodes)
  return size <= 100
    ? Array.from({ length: size }, (_, i) => i + 1)
    : [...new Set(episodes)].sort((a, b) => a - b)
}

// Width excludes the pinned labels and season averages. Size whole columns
// together so neither end of the grid opens on a slice of a score.
export function heatWindow(width: number, count: number, scrollLeft: number) {
  const visible = Math.max(1, Math.floor(width / 44))
  if (visible >= count || width <= 0) return null
  const pitch = width / visible
  const first = Math.max(0, Math.min(count - visible, Math.round(scrollLeft / pitch)))
  return { first, last: first + visible - 1, pitch }
}
