import catalog from './reelCatalog.json' with { type: 'json' }

export const recordings = catalog
export type Track = keyof typeof catalog
export const tracks = (Object.keys(catalog) as Track[]).sort((a, b) =>
  catalog[a].name.localeCompare(catalog[b].name, 'en'),
)
export const musicOptions = ['genre', 'daily', ...tracks, 'none'] as const
export type Music = (typeof musicOptions)[number]

// Match translated film genres to the composer's original mood and genre tags.
const moods = {
  Fantastique: /^(dreamy|mysterious|adventurous|grandiose)$/,
  Thriller: /^(dark|sinister|brooding|sombre|ominous|noir)$/,
  Action: /^(intense|driving|heroic|epic|energetic)$/,
  Aventure: /^(adventurous|uplifting|inspirational)$/,
  Comédie: /^(playful|comedic|happy|fun|cute)$/,
  Romance: /^(romantic|blissful|passionate|dreamy)$/,
  Drame: /^(emotional|bittersweet|melancholy|sad|thoughtful|reflective)$/,
  Calme: /^(calm|peaceful|relaxed|meditative)$/,
}
export type Mood = keyof typeof moods
export const filters = Object.keys(moods) as Mood[]
export function matchesMood(id: Track, mood: Mood) {
  return recordings[id].tags.some((tag) => moods[mood].test(tag))
}
function category(genres: readonly string[]): Mood | undefined {
  const genre = genres.join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  if (/horreur|horror|thriller|crime|policier|myst|suspense/.test(genre)) return 'Thriller'
  if (/fantas|magie|magic|fairy/.test(genre)) return 'Fantastique'
  if (/action|guerre|war\b|sci[ -]?(ence[ -]?)?fi/.test(genre)) return 'Action'
  if (/aventure|adventure|sport|document|histor/.test(genre)) return 'Aventure'
  if (/famill|family|enfant|children|animation|jeunesse|comed|musical/.test(genre)) return 'Comédie'
  if (/roman/.test(genre)) return 'Romance'
  if (/dram/.test(genre)) return 'Drame'
}
export function trackFor(
  music: Music | undefined,
  day: string,
  genres: readonly string[] = [],
): Track | undefined {
  if (music === undefined || music === 'none') return
  if (music === 'genre' || music === 'daily') {
    const mood = music === 'genre' && category(genres)
    const choices = mood ? tracks.filter((track) => matchesMood(track, mood)) : tracks
    const index = Math.floor(Date.parse(day) / 86400000)
    if (!Number.isFinite(index) || !choices.length) throw Error('audio')
    return choices[((index % choices.length) + choices.length) % choices.length]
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
