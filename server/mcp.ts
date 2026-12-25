import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { studio, paidSchemas, type PaidName } from './studio.ts'
import { tools } from '../shared/studio.ts'
import { community } from './community.ts'
import { validId } from '../shared/model.ts'
import { picks } from '../shared/picks.ts'
import { fold } from './catalog.ts'

export function findPicks(q: string) {
  return picks
    .filter((p) => fold(p.name).includes(fold(q)))
    .map(({ id, name, kind, year }) => ({ id, name, kind, year }))
}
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
  const server = new McpServer({ name: 'watchpeak', version: '1.0.0' })
  server.registerTool(
    'find_titles',
    {
      description: 'Chercher un titre dans la sélection de Watch Peak.',
      inputSchema: { q: z.string().min(1).max(100) },
      annotations: { readOnlyHint: true },
    },
    async ({ q }) => respond(findPicks(q)),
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
