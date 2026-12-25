import { z } from 'zod'
import type { Request, Response } from 'express'
import { watchEnabled } from './whereToWatch.ts'
import { watchId } from '../shared/watch.ts'
import { titlePath } from '../shared/pages.ts'
import { validId, type Card } from '../shared/model.ts'
import { audienceData, audienceSources } from '../shared/audience.ts'
import { picks } from '../shared/picks.ts'
import { community } from './community.ts'
import { detail, fold, search } from './catalog.ts'
import { optional } from './network.ts'

export const audienceInput = z
  .strictObject({
    id: z.string().regex(validId),
    source: z
      .enum(audienceSources)
      .optional()
      .describe('Single provider. Omit for all audience scores.'),
    season: z
      .int()
      .min(1)
      .max(9999)
      .optional()
      .describe("Include this season's episodes, up to 50 at a time."),
    offset: z
      .int()
      .min(0)
      .max(100000)
      .optional()
      .describe('For episodes only. Use nextOffset with the same season and source.'),
  })
  .refine((v) => v.offset === undefined || v.season !== undefined)
export async function audience(args: z.infer<typeof audienceInput>) {
  const [title, members] = await Promise.all([
    detail(args.id),
    !args.source || args.source === 'Watch Peak' ? optional(community(args.id)) : undefined,
  ])
  if (!title || (args.source === 'Watch Peak' && !members)) return
  const allowed = process.env.AUDIENCE_SOURCES?.split(',').map((s) => s.trim())
  const path = titlePath(title)
  const origin = process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).origin : ''
  const url = origin + path
  return {
    ...audienceData(title, members, args, allowed),
    url,
    watchUrl: watchEnabled() && watchId(title) && !title.imdbDaily?.personal ? url + '#watch' : null,
  }
}
export async function audienceRoute(req: Request, res: Response) {
  const data: Record<string, unknown> = { ...req.query }
  if ('id' in data) return res.status(400).json({ error: 'invalid_parameters' })
  for (const key of ['season', 'offset']) {
    const value = data[key]
    if (typeof value === 'string' && /^(0|[1-9]\d{0,5})$/.test(value)) data[key] = Number(value)
  }
  const input = audienceInput.safeParse({ ...data, id: req.params.id })
  if (!input.success) return res.status(400).json({ error: 'invalid_parameters' })
  const result = await audience(input.data)
  if (!result) return res.status(503).json({ error: 'temporarily_unavailable' })
  res.set('Cache-Control', 'no-store').json(result)
}

export function findPicks(q: string) {
  return picks
    .filter((p) => fold(p.name).includes(fold(q)))
    .map(({ id, name, kind, year }) => ({ id, name, kind, year }))
}
export async function findTitles(q: string) {
  const value = q.trim()
  const items: readonly Card[] = value.length >= 2 ? await search(value) : findPicks(value)
  return items.map(({ id, name, kind, year }) => ({ id, name, kind, year: String(year ?? '') }))
}
