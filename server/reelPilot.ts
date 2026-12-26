import { z } from 'zod'
import { nextRuns, type ReelConfig } from '../shared/reels.ts'
import { reviewUntil } from './reelReview.ts'
import type { IgAccount } from './instagram.ts'

// A host-approved trial is bound to an existing operator draft. A review
// login or a one-shot receipt alone never authorizes scheduled publishing.
export function pilotAccount(a: IgAccount, job: string, now = Date.now()) {
  const [id, start] = process.env.REELS_PILOT?.split(':') ?? []
  const [owner, target] = process.env.REELS_TEST_POST?.split(':') ?? []
  return (
    z.uuid().safeParse(id).success &&
    id === job &&
    z.iso.date().safeParse(start).success &&
    a.owner === owner &&
    owner === process.env.REELS_REVIEW_ACCESS?.split(':')[0] &&
    a.instagram_id === target &&
    a.username === 'watchpeakapp' &&
    Date.parse(a.expires_at) > now &&
    !!reviewUntil(a.owner, now)
  )
}

export function pilotSlots(a: IgAccount, job: string, c: ReelConfig, now = Date.now()) {
  if (!pilotAccount(a, job, now)) return []
  const start = process.env.REELS_PILOT!.split(':')[1]
  if (
    c.start !== start ||
    c.end !== new Date(Date.parse(start) + 2 * 86400000).toISOString().slice(0, 10) ||
    !c.repeat ||
    c.zone !== 'Europe/Paris' ||
    c.times.length !== 1 ||
    c.times[0] !== '18:00' ||
    c.mode !== 'trending' ||
    c.chart !== 'all' ||
    c.category !== 'all' ||
    c.rank !== 0 ||
    c.duration !== 7 ||
    c.music !== 'genre' ||
    c.locale !== 'en' ||
    c.feed ||
    c.hook ||
    c.author ||
    c.source ||
    c.season ||
    c.page !== 1 ||
    c.caption !== '{title} · {score} #WatchPeak'
  )
    return []
  const times = nextRuns(c, Date.parse(start) - 86400000, 4)
  return times.length === 3 && times.every((t) => pilotAccount(a, job, t)) ? times : []
}
