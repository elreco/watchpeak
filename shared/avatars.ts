export const avatars = {
  initial: 'Initiale',
  orbit: 'Astronaute',
  fox: 'Renard',
  cat: 'Chat',
  robot: 'Robot',
  ghost: 'Fantôme',
  frog: 'Grenouille',
  popcorn: 'Pop-corn',
  rabbit: 'Lapin',
  owl: 'Hibou',
  alien: 'Extraterrestre',
  panda: 'Panda',
} as const
export type Portrait = { handle: string; tint: number; avatar?: string }
export function avatarKey(value?: string) {
  return value && Object.hasOwn(avatars, value) ? (value as keyof typeof avatars) : 'initial'
}
