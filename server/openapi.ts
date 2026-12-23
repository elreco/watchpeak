import { z } from 'zod'
import { validId } from '../shared/model.ts'
import { monthlyLimit, tools, toolNames } from '../shared/studio.ts'
import { paidSchemas } from './studio.ts'

const id = z.string().regex(validId)
const count = z.int().nonnegative()
const score = z.number().min(1).max(10)
const rating = z.object({ season: count, episode: count, score, votes: count })
const community = { scale: z.literal(10), source: z.literal('Watch Peak') }
const paidResult = { status: z.literal(200), remaining: z.int().min(0).max(monthlyLimit) }
const responses = {
  find_titles: z.array(z.object({ id, name: z.string(), kind: z.string(), year: z.string() })),
  community_ratings: z.object({
    id,
    ...community,
    overall: rating.nullable(),
    episodes: z.array(rating),
  }),
  community_history: z.object({
    ...paidResult,
    id,
    ...community,
    observations: z.array(z.object({ day: z.iso.date(), score, votes: count })).max(365),
  }),
  compare_titles: z.object({
    ...paidResult,
    ...community,
    titles: z
      .array(
        z.object({
          id,
          score: score.nullable(),
          votes: count,
          episodesRated: count,
          bestEpisode: rating.nullable(),
        }),
      )
      .min(2)
      .max(5),
  }),
  analyze_ratings: z.object({
    ...paidResult,
    scale: z.literal(10),
    count,
    missing: count,
    mean: score,
    median: score,
    standardDeviation: z.number().nonnegative(),
    best: z.object({ episode: z.int().positive(), score }),
    streakAtLeast8: z.array(z.int().positive()),
    bestTrio: z.object({ episodes: z.array(z.int().positive()).length(3), mean: score }).nullable(),
    distribution: z.array(z.object({ min: z.number(), count })),
  }),
}
const schema = (type: z.ZodType) => z.toJSONSchema(type, { target: 'openapi-3.0', io: 'input' })
function request(name: keyof typeof tools) {
  if (name === 'analyze_ratings' || name === 'compare_titles') {
    const body = schema(paidSchemas[name])
    if (name === 'compare_titles') Object.assign(body.properties!.ids, { uniqueItems: true })
    const example =
      name === 'analyze_ratings'
        ? { scores: [9, 7.5, null, 8, 9, 10] }
        : { ids: ['series-tt0903747', 'series-tt0944947'] }
    return {
      requestBody: { required: true, content: { 'application/json': { schema: body, example } } },
    }
  }
  const search = name === 'find_titles'
  return {
    parameters: [
      {
        name: search ? 'q' : 'id',
        in: search ? 'query' : 'path',
        required: !search,
        schema: schema(search ? z.string().max(100) : id),
        example: search ? 'Breaking Bad' : 'series-tt0903747',
      },
    ],
  }
}
export function openapi(origin: string) {
  const paths: Record<string, unknown> = {}
  for (const name of toolNames) {
    const { title, hint, method, paid, path } = tools[name]
    const target = path.endsWith('/') ? path + '{id}' : path
    const headers = paid
      ? {
          'X-WatchPeak-Limit': {
            description: 'Monthly quota, shared with MCP',
            schema: { type: 'integer', example: monthlyLimit },
          },
          'X-WatchPeak-Remaining': {
            description: 'Remaining units after this call',
            schema: { type: 'integer', minimum: 0 },
          },
        }
      : undefined
    paths[target] = {
      [method.toLowerCase()]: {
        operationId: name,
        summary: title,
        description: hint,
        security: paid ? [{ Studio: [] }] : [],
        tags: [paid ? 'Studio' : 'Public'],
        ...request(name),
        responses: {
          '200': {
            description: 'OK',
            headers,
            content: { 'application/json': { schema: schema(responses[name]) } },
          },
          '400': { description: 'Invalid input' },
          '429': { description: 'Rate limit or monthly quota' },
          '503': { description: 'Service unavailable' },
          ...(paid
            ? { '401': { description: 'Missing key' }, '403': { description: 'Studio key required' } }
            : {}),
        },
      },
    }
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'Watch Peak',
      version: '1.1.0',
      description: 'Community ratings and user-supplied scores. 60 requests per minute per IP.',
    },
    externalDocs: { url: origin + '/api' },
    servers: [{ url: origin }],
    paths,
    components: {
      securitySchemes: {
        Studio: { type: 'http', scheme: 'bearer', bearerFormat: 'Watch Peak Studio API key' },
      },
    },
  }
}
