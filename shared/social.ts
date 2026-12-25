export const memberPath = (handle: string) => '/membre/' + handle
export const isMemberPath = (path: string) => /^\/membre\/[a-zA-Z0-9_]{1,24}$/.test(path)
export const isSocialPath = (path: string) =>
  path === '/communaute' || path === '/mon-profil' || isMemberPath(path)

export type Target = { title: string; season: number; episode: number }
export function discussionHash(target?: Pick<Target, 'season' | 'episode'>, focus?: string) {
  return (
    '#discussion' +
    (target ? '-' + target.season + 'x' + target.episode : '') +
    (focus ? '-' + focus : '')
  )
}
export function discussionRoute(hash: string) {
  const match =
    /^#discussion(?:-(\d{1,4})x(\d{1,5}))?(?:-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}))?$/.exec(
      hash,
    )
  if (!match || !!Number(match[1]) !== !!Number(match[2]) || Number(match[2]) > 10000) return
  return {
    season: match[1] ? Number(match[1]) : undefined,
    episode: match[2] ? Number(match[2]) : undefined,
    focus: match[3] || undefined,
  }
}
