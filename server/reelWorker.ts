import { randomUUID } from 'node:crypto'
import { serviceDb } from './billing.ts'
import { community } from './community.ts'
import { optional } from './network.ts'
import { currentTitle } from '../shared/freshness.ts'
import { mergeCommunity } from '../shared/model.ts'
import { detail } from './catalog.ts'
import { trending } from './trending.ts'
import { shareArt } from './shareArt.ts'
import { withVideo } from './reelVideo.ts'
import { tryMediaTask } from './mediaTask.ts'
import { displayRevision } from './imdb/runtime.ts'
import {
  nextRuns,
  pickTrend,
  reelContent,
  type ReelConfig,
  type Schedule,
  type Publication,
} from '../shared/reels.ts'
import * as ig from './instagram.ts'
import { recordings } from '../shared/reelMusic.ts'
import { reviewReceipt, reviewUntil } from './reelReview.ts'
import { pilotAccount, pilotSlots } from './reelPilot.ts'

const db = serviceDb!
type Job = Schedule & { owner: string; instagram_id: string }
type Receipt = Publication & { owner: string; media_id: string; instagram_id: string }
const iso = (at = Date.now()) => new Date(at).toISOString()
const hour = 3600000
export async function paid(member: string) {
  const { data } = await db.rpc('wp_reel_paid', { member }).throwOnError()
  return data === true
}
export async function accountFor(owner: string): Promise<ig.IgAccount | null> {
  const { data } = await db
    .from('wp_reel_accounts')
    .select('*')
    .eq('owner', owner)
    .maybeSingle()
    .throwOnError()
  return data
}

export async function resolveContent(c: ReelConfig, last: string | null, slot = Date.now()) {
  const trend = c.mode === 'trending' ? pickTrend(c, await trending(), last) : undefined
  const titleId = c.mode === 'title' ? c.titleId : trend?.card.id
  if (!titleId) throw new ig.IgError('empty')
  const [item, votes] = await Promise.all([detail(titleId), optional(community(titleId))])
  if (!item || item.id !== titleId) throw new ig.IgError('empty')
  const content = reelContent(
    c,
    mergeCommunity(currentTitle(item, Date.now()), votes ?? []),
    ig.origin,
    trend?.rank,
    slot,
  )
  return { content, titleId }
}

async function run(input: Job) {
  const { owner, instagram_id, id, config: c } = input
  const revision = randomUUID()
  const scheduled = input.next_at!
  const { data: lease } = await db
    .from('wp_reel_jobs')
    .update({ revision, lock_until: iso(Date.now() + 8 * 60000) })
    .eq('id', id)
    .eq('owner', owner)
    .eq('revision', input.revision)
    .eq('next_at', scheduled)
    .eq('status', 'active')
    .select('id')
    .maybeSingle()
    .throwOnError()
  if (!lease) return
  const finish = async (state: Partial<Schedule>) => {
    await db
      .from('wp_reel_jobs')
      .update({ ...state, lock_until: null, revision: randomUUID(), updated_at: iso() })
      .eq('owner', owner)
      .eq('id', id)
      .eq('revision', revision)
      .throwOnError()
  }
  const account = await accountFor(owner)
  const receipt = randomUUID()
  const events = () => db.from('wp_reel_events')
  const { error } = await events().insert({
    id: receipt,
    owner,
    schedule_id: id,
    name: c.name,
    scheduled_at: scheduled,
    instagram_id,
    username: account?.username ?? '',
    status: 'preparing',
  })
  if (error) {
    if (error.code !== '23505') throw error
    // Process died while holding the lease. A publication may have succeeded at Meta.
    await events()
      .update({ status: 'uncertain', reason: 'uncertain' })
      .eq('schedule_id', id)
      .eq('scheduled_at', scheduled)
      .in('status', ['preparing', 'publishing'])
      .throwOnError()
    return finish({ status: 'failed', next_at: null })
  }
  const change = async (fields: Record<string, unknown>) => {
    await events().update(fields).eq('id', receipt).eq('owner', owner).throwOnError()
  }
  let sent = false,
    halt = false
  let last = input.last_title
  try {
    if (!account || account.instagram_id !== instagram_id) throw new ig.IgError('access')
    const pilot = pilotSlots(account, id, c).includes(Date.parse(scheduled))
    if (!pilot && !(await paid(owner))) throw new ig.IgError('access')
    if (Date.now() - Date.parse(scheduled) > 20 * 60000) throw new ig.IgError('late')
    const { content, titleId } = await resolveContent(c, last, Date.parse(scheduled))
    await change({ title: content.model.title })
    if (!content.valid) throw new ig.IgError('empty')
    const art = await shareArt(content.title)
    const media_id = await withVideo(content, art, async (video) => {
      const result = await ig.publish(
        account,
        ig.origin + '/api/reels/video/' + video,
        content.caption,
        c.feed,
        async () => {
          if (pilot) {
            const current = await accountFor(owner)
            const now = Date.now()
            const slot = Date.parse(scheduled)
            if (
              !current ||
              current.sealed_token !== account.sealed_token ||
              !pilotSlots(current, id, c, now).includes(slot) ||
              now < slot ||
              now - slot > 20 * 60000
            )
              return false
            // Claim this specific receipt first. The final compare-and-set on
            // the job serializes with pause, edits, disconnect and lease expiry.
            const { data: claim } = await events()
              .update({ status: 'publishing' })
              .eq('id', receipt)
              .eq('status', 'preparing')
              .eq('schedule_id', id)
              .eq('owner', owner)
              .eq('instagram_id', instagram_id)
              .eq('scheduled_at', scheduled)
              .select('id')
              .maybeSingle()
              .throwOnError()
            if (!claim) return false
            const { data: active } = await db
              .from('wp_reel_jobs')
              .update({ lock_until: iso(now + 8 * 60000) })
              .eq('id', id)
              .eq('owner', owner)
              .eq('instagram_id', instagram_id)
              .eq('status', 'active')
              .eq('revision', revision)
              .eq('next_at', scheduled)
              .gt('lock_until', iso())
              .select('id')
              .maybeSingle()
              .throwOnError()
            return !!active
          }
          const { data } = await db
            .rpc('wp_reel_publish_gate', { receipt, expected: revision })
            .throwOnError()
          return data === true
        },
        { audioName: content.settings.track && recordings[content.settings.track].name },
      )
      sent = true
      return result
    })
    await change({
      status: 'published',
      media_id,
      measure_at: account.insights ? iso(Date.now() + hour) : null,
    })
    last = titleId
    const permalink = await ig.permalink(account, media_id).catch(() => null)
    if (permalink) await change({ permalink }).catch(() => {})
  } catch (e) {
    const reason = sent
      ? 'uncertain'
      : e instanceof ig.IgError
        ? e.message
        : e instanceof Error && e.message === 'audio'
          ? 'audio'
          : 'render'
    const skipped = ['empty', 'late', 'cancelled'].includes(reason)
    halt = ['expired', 'access', 'uncertain', 'cancelled'].includes(reason) || !c.repeat
    await change({
      status: reason === 'uncertain' ? 'uncertain' : skipped ? 'skipped' : 'failed',
      reason,
    })
  }
  const next = !halt && c.repeat ? nextRuns(c, Date.now())[0] : undefined
  await finish({
    status: halt ? 'failed' : next ? 'active' : 'done',
    next_at: next ? iso(next) : null,
    last_title: last,
  })
}

export async function recordInsights(e: Receipt) {
  const a = await accountFor(e.owner)
  const events = db.from('wp_reel_events')
  const age = Date.now() - Date.parse(e.scheduled_at)
  const next = age < hour ? 1 : age < 24 * hour ? 24 : age < 168 * hour ? 168 : null
  const measure_at = next ? iso(Date.parse(e.scheduled_at) + next * hour) : null
  try {
    if (
      !a?.insights ||
      a.instagram_id !== e.instagram_id ||
      (!(await paid(e.owner)) &&
        !pilotAccount(a, e.schedule_id) &&
        (!reviewUntil(e.owner) || reviewReceipt(a) !== e.id))
    )
      throw new ig.IgError('access')
    const metrics = await ig.insights(a, e.media_id)
    const link = e.permalink ?? (await ig.permalink(a, e.media_id).catch(() => null))
    await events
      .update({ metrics: { ...e.metrics, ...metrics }, measured_at: iso(), measure_at, permalink: link })
      .eq('id', e.id)
      .eq('owner', e.owner)
      .throwOnError()
  } catch (error) {
    await db
      .from('wp_reel_events')
      .update({ measure_at: measure_at && a?.insights ? measure_at : null })
      .eq('id', e.id)
      .eq('owner', e.owner)
      .throwOnError()
    throw error
  }
}

async function maintain() {
  const { data: accounts } = await db
    .from('wp_reel_accounts')
    .select('*')
    .lte('refresh_at', iso())
    .limit(2)
    .throwOnError()
  for (const a of accounts ?? []) {
    const fields =
      Date.parse(a.expires_at) > Date.now() && (await paid(a.owner))
        ? await ig.refresh(a).catch(() => ({ refresh_at: iso(Date.now() + 6 * hour) }))
        : { refresh_at: null }
    await db
      .from('wp_reel_accounts')
      .update(fields)
      .eq('owner', a.owner)
      .eq('expires_at', a.expires_at)
      .throwOnError()
  }
  const { data: checks } = await db
    .from('wp_reel_events')
    .select('*')
    .lte('measure_at', iso())
    .limit(3)
    .throwOnError()
  for (const e of checks ?? []) await recordInsights(e).catch(() => {})
}

let working = false
export async function dispatch(ticket: string) {
  if (working || !db || !ig.configured) return false
  working = true
  try {
    const { data } = await db
      .from('wp_reel_wake')
      .delete()
      .eq('ticket', ticket)
      .gt('created_at', iso(Date.now() - 3 * 60000))
      .select('singleton')
      .maybeSingle()
      .throwOnError()
    if (!data) return false
    const start = Date.now()
    const { data: jobs } = await db
      .from('wp_reel_jobs')
      .select('*')
      .eq('status', 'active')
      .lte('next_at', iso())
      .or('lock_until.is.null,lock_until.lt.' + iso())
      .order('next_at')
      .limit(5)
      .throwOnError()
    // One encoder at a time on the same small Fly machine.
    for (const job of jobs ?? []) {
      if (Date.now() - start > 95000) break
      // A cold deploy can still be building its first local index. Defer
      // briefly instead of silently publishing a partial score.
      if (
        process.env.IMDB_DAILY_DISPLAY === 'licensed' &&
        !displayRevision() &&
        (!job.config.source || job.config.source === 'IMDb') &&
        (job.config.mode === 'trending' || !job.config.titleId.startsWith('game-')) &&
        Date.now() - Date.parse(job.next_at!) < 180000
      )
        continue
      if (!(await tryMediaTask(() => run(job)))) break
    }
    await maintain()
    return true
  } finally {
    working = false
  }
}
