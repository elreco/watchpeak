import { z } from 'zod'
import type { IgAccount } from './instagram.ts'
import type { ReelConfig } from '../shared/reels.ts'

// Separate seats for the operator and the external reviewer. Neither grants
// a subscription, scheduled publishing or access to anyone else's account.
export function reviewUntil(owner: string, now = Date.now()) {
  if (!z.uuid().safeParse(owner).success) return null
  for (const [value, days] of [
    [process.env.REELS_REVIEW_ACCESS, 7],
    [process.env.REELS_META_REVIEW, 365],
  ] as const) {
    const [id, start] = value?.split(':') || []
    if (id !== owner || !/^\d{13}$/.test(start)) continue
    const end = Number(start) + days * 86400000
    if (now >= Number(start) && now < end) return end
  }
  return null
}

// One server-generated receipt per grant, fixed across sessions and restarts.
export function reviewReceipt(a: IgAccount, c?: ReelConfig) {
  if (!reviewUntil(a.owner) || !(Date.parse(a.expires_at) > Date.now())) return null
  const [operator, destination, id] = process.env.REELS_TEST_POST?.split(':') || []
  const [reviewer, , demo] = process.env.REELS_META_REVIEW?.split(':') || []
  if (
    a.owner === operator &&
    a.username === 'watchpeakapp' &&
    a.instagram_id === destination &&
    z.uuid().safeParse(id).success
  ) {
    if (
      c &&
      (c.mode !== 'trending' ||
        c.category !== 'all' ||
        c.chart !== 'all' ||
        c.rank > 1 ||
        c.locale !== 'en' ||
        c.duration !== 7 ||
        (c.music && c.music !== 'none') ||
        c.feed ||
        c.hook ||
        c.author ||
        c.source ||
        c.caption !== '{title} · {score} #WatchPeak')
    )
      return null
    return id
  }
  if (
    a.owner === reviewer &&
    a.username !== 'watchpeakapp' &&
    a.instagram_id !== destination &&
    z.uuid().safeParse(demo).success
  )
    return demo
  return null
}
