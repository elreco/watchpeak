// Only artist-licensed excerpts, with their original URLs in public/music/CREDITS.md.
export const tracks = [
  'the-miracle-of-flight',
  'titan',
  'the-climb',
  'signal-to-noise',
  'undertow',
  'midvinter',
  'a-kind-of-hope',
] as const
export type Track = (typeof tracks)[number]
export const musicOptions = ['genre', 'daily', ...tracks, 'none'] as const
export type Music = (typeof musicOptions)[number]
export const recordings: Record<Track, { name: string; sha256: string }> = {
  'the-miracle-of-flight': {
    name: 'The Miracle of Flight · Scott Buckley',
    sha256: '124a2e63040d65a7fa4ae63fe00e0b2088780f50e1ac7f3c6ba5cc316b56cce0',
  },
  titan: {
    name: 'Titan · Scott Buckley',
    sha256: '4c631dada07f303473188bbb24feee86a916456287638209b28dc4c7e52de793',
  },
  'the-climb': {
    name: 'The Climb · Scott Buckley',
    sha256: 'b7c84ca7462d41247dedae0c06e1aae265ecd9b26e61c128100bc55c08e44767',
  },
  'signal-to-noise': {
    name: 'Signal to Noise · Scott Buckley',
    sha256: '93c9d84b7953b09c371e79ceff1f30d0993ee09820b2a3d8a099132a98908c10',
  },
  undertow: {
    name: 'Undertow · Scott Buckley',
    sha256: 'f63bed8585fb394d8fa13890906d186613dd93eb57ceac8183d3f1cdfd4a6f8a',
  },
  midvinter: {
    name: 'Midvinter · Scott Buckley',
    sha256: 'af8c0ca4f3ebf42eaf314b6d68f678d74bf085c5a43ff0b488f3f4e38a89700f',
  },
  'a-kind-of-hope': {
    name: 'A Kind of Hope · Scott Buckley',
    sha256: 'deb792434528a2d80f427836fe737bfe14ae9ab674cb2ae0f4c8f50515fc7353',
  },
}
export function trackFor(
  music: Music | undefined,
  day: string,
  genres: readonly string[] = [],
): Track | undefined {
  if (music === undefined || music === 'none') return
  if (music === 'genre') {
    const genre = genres.join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    if (/fantas|magie|magic|fairy/.test(genre)) return 'the-miracle-of-flight'
    if (/horreur|horror|thriller|crime|policier|myst|suspense/.test(genre)) return 'signal-to-noise'
    if (/action|guerre|war\b|sci[ -]?(ence[ -]?)?fi/.test(genre)) return 'titan'
    if (/aventure|adventure|sport|document|histor/.test(genre)) return 'the-climb'
    if (/famill|family|enfant|children|animation|jeunesse/.test(genre)) return 'midvinter'
    if (/roman|comed|musical/.test(genre)) return 'a-kind-of-hope'
    if (/dram/.test(genre)) return 'undertow'
  }
  if (music === 'genre' || music === 'daily') {
    const index = Math.floor(Date.parse(day) / 86400000)
    if (!Number.isFinite(index)) throw Error('audio')
    return tracks[((index % tracks.length) + tracks.length) % tracks.length]
  }
  if (!tracks.includes(music)) throw Error('audio')
  return music
}
export function credit(track: Track) {
  return (
    recordings[track].name +
    ' (excerpt)\nhttps://www.scottbuckley.com.au/library/' +
    track +
    '/\nCC BY 4.0 · https://creativecommons.org/licenses/by/4.0/'
  )
}
