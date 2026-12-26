import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { studio, paidSchemas, type PaidName } from './studio.ts'
import { tools } from '../shared/studio.ts'
import { community } from './community.ts'
import { validId } from '../shared/model.ts'
import { audience, audienceInput, findTitles } from './audience.ts'
export { findPicks } from './audience.ts'
export async function votes(id: string) {
  // Keep the published REST and MCP response contract independent of UI histograms.
  const rows = (await community(id)).map(({ season, episode, score, votes }) => ({
    season,
    episode,
    score,
    votes,
  }))
  return {
    id,
    scale: 10,
    source: 'Watch Peak',
    overall: rows.find((v) => !v.season) ?? null,
    episodes: rows.filter((v) => v.season),
  }
}
function respond(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] }
}
export async function mcp(req: Request, res: Response) {
  const server = new McpServer({ name: 'watchpeak', version: '1.2.0' })
  server.registerTool(
    'find_titles',
    {
      description:
        'Search Watch Peak and its connected film, TV, anime and game catalogues. Use the returned id with audience_ratings.',
      inputSchema: { q: z.string().min(1).max(100) },
      annotations: { readOnlyHint: true },
    },
    async ({ q }) => respond(await findTitles(q)),
  )
  server.registerTool(
    'community_ratings',
    {
      description:
        'Notes de la communauté Watch Peak sur 10, globales et par épisode. Une note absente signifie aucun vote.',
      inputSchema: { id: z.string().regex(validId) },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => respond(await votes(id)),
  )
  server.registerTool(
    'audience_ratings',
    {
      description:
        'Audience ratings by provider (including IMDb and Metacritic PC player scores when available), original scores, vote counts and unweighted average out of 10. Steam positive percent is separate. Omit season for a summary. Set season to include episodes, follow nextOffset until null. Missing scores are not zero.',
      inputSchema: audienceInput,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const data = await audience(args)
      return data
        ? { ...respond(data), structuredContent: data }
        : { ...respond({ error: 'temporarily_unavailable' }), isError: true }
    },
  )
  if (req.get('authorization')?.startsWith('Bearer wp_')) {
    for (const name of Object.keys(paidSchemas) as PaidName[]) {
      server.registerTool(
        name,
        {
          description: 'Studio · ' + tools[name].hint,
          inputSchema: paidSchemas[name],
          annotations: { readOnlyHint: true },
        },
        async (args: unknown) => {
          const result = await studio(req, name, args)
          return { ...respond(result), isError: result.status !== 200 }
        },
      )
    }
  }
  res.set('Cache-Control', 'private, no-store')
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  res.on('close', () => void server.close())
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
}
