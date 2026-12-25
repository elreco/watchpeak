import { z } from 'zod'
import type { Request, Response } from 'express'
import { comparisonLimit } from '../shared/compare.ts'
import { comparisonRow, isList, sequenceStats, monthlyLimit } from '../shared/studio.ts'
import { validId } from '../shared/model.ts'
import { audience } from './audience.ts'
import { community } from './community.ts'
import { consume, history } from './billing.ts'

export const paidSchemas = {
  analyze_ratings: z
    .object({
      scores: z
        .array(z.number().min(1).max(10).nullable())
        .min(1)
        .max(500)
        .refine((a) => a.some((x) => x !== null)),
    })
    .strict(),
  compare_titles: z
    .object({
      ids: z.array(z.string().regex(validId)).min(2).max(comparisonLimit).refine(isList),
      includeAudience: z
        .boolean()
        .optional()
        .describe('Include separate multi-source public ratings for each title.'),
    })
    .strict(),
  community_history: z.object({ id: z.string().regex(validId) }).strict(),
}
export type PaidName = keyof typeof paidSchemas
const errors: Record<number, string> = {
  400: 'invalid_parameters',
  401: 'key_required',
  403: 'studio_access_required',
  429: 'monthly_quota_exceeded',
  503: 'temporarily_unavailable',
}
export async function studio(req: Request, name: PaidName, input: unknown) {
  const args = paidSchemas[name].safeParse(input)
  if (!args.success) return { status: 400, error: errors[400] }
  try {
    if ('id' in args.data) {
      const result = await history(req, args.data.id)
      return result.status === 200 ? result : { status: result.status, error: errors[result.status] }
    }
    const access = await consume(req)
    if (access.remaining === undefined) return { status: access.status, error: errors[access.status] }
    if ('scores' in args.data) return { ...access, ...sequenceStats(args.data.scores) }
    const { ids, includeAudience } = args.data
    const titles = await Promise.all(
      ids.map(async (id) => {
        const [members, external] = await Promise.all([
          community(id),
          includeAudience ? audience({ id }) : undefined,
        ])
        const row = comparisonRow(id, members)
        if (!includeAudience) return row
        return {
          ...row,
          audience: external ? { average: external.average, ratings: external.ratings } : null,
        }
      }),
    )
    return { ...access, scale: 10, source: 'Watch Peak', titles }
  } catch {
    return { status: 503, error: errors[503] }
  }
}
export function studioRoute(name: PaidName) {
  return async (req: Request, res: Response) => {
    const result = await studio(
      req,
      name,
      name === 'community_history' ? { id: req.params.id } : req.body,
    )
    res.set('Cache-Control', 'private, no-store')
    if ('remaining' in result && result.remaining !== undefined)
      res.set('X-WatchPeak-Remaining', String(result.remaining))
    res.set('X-WatchPeak-Limit', String(monthlyLimit)).status(result.status).json(result)
  }
}
