import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { createHash } from 'node:crypto'
import express from 'express'
import { home } from '../shared/model.ts'
import { makeRequest } from '../shared/requests.ts'
import { monthlyLimit } from '../shared/studio.ts'

test('REST et MCP partagent droits et compteur Studio, sans appel à un service externe', async (t) => {
  const serve = async (app: express.Express) => {
    const server = app.listen(0, '127.0.0.1')
    t.after(() => {
      server.closeAllConnections()
      server.close()
    })
    await once(server, 'listening')
    return 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  }
  const mock = express()
  const valid = 'wp_' + '1'.repeat(64)
  const digest = createHash('sha256').update(valid).digest('hex')
  const overall = { season: 0, episode: 0, score: 8.5, votes: 21 }
  const best = { season: 2, episode: 3, score: 9, votes: 7 }
  const obs = [{ day: '2026-07-01', score: 8.5, votes: 21 }]
  let remaining = monthlyLimit,
    checks = 0
  mock.use(express.json())
  mock.post('/rest/v1/rpc/wp_consume', (req, res) => {
    checks++
    if (req.body.digest !== digest) return res.json(null)
    res.json(remaining > 0 ? --remaining : -1)
  })
  // Simulate a self-hosted database that has not installed the histogram RPC yet.
  mock.post('/rest/v1/rpc/wp_score_details', (_, res) => res.status(404).json({ code: 'PGRST202' }))
  mock.post('/rest/v1/rpc/wp_scores', (req, res) =>
    res.json(req.body.media === home ? [overall, best] : []),
  )
  mock.get('/rest/v1/wp_daily', (req, res) =>
    res.json(req.query.title_id === 'eq.' + home && req.query.limit === '365' ? obs : []),
  )
  process.env.SUPABASE_URL = await serve(mock)
  process.env.SUPABASE_SECRET_KEY = 'local-server'
  process.env.SUPABASE_PUBLISHABLE_KEY = 'local-browser'
  delete process.env.STRIPE_RESTRICTED_KEY
  const { studioRoute } = await import('../server/studio.ts')
  const { mcp } = await import('../server/mcp.ts')
  const app = express()
  app.use(express.json())
  app.post('/v1/analyze', studioRoute('analyze_ratings'))
  app.post('/v1/compare', studioRoute('compare_titles'))
  app.get('/v1/history/:id', studioRoute('community_history'))
  app.post('/mcp', mcp)
  const origin = await serve(app)
  const run = async (req: ReturnType<typeof makeRequest>, key = valid) => {
    const { url, method, headers, body } = req
    const response = await fetch(url, {
      method,
      headers: { ...headers, ...(key ? { Authorization: 'Bearer ' + key } : {}) },
      body,
    })
    const data = await response.json()
    assert.ok(!JSON.stringify(data).includes(valid))
    return { status: response.status, headers: response.headers, data }
  }
  const analysis = makeRequest(origin, 'analyze_ratings', { scores: [7, null, 9] }, false)
  const comparison = (ids: string[]) => makeRequest(origin, 'compare_titles', { ids }, false)
  const list = {
    ...makeRequest(origin, 'find_titles', { q: 'breaking' }, true),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  }
  assert.equal((await run(list, '')).data.result.tools.length, 2)
  assert.equal((await run(list)).data.result.tools.length, 5)
  assert.equal((await run(analysis, '')).status, 401)
  for (const scores of [[], [null], [0], [11], Array(501).fill(5)]) {
    assert.equal((await run(makeRequest(origin, 'analyze_ratings', { scores }, false))).status, 400)
  }
  for (const ids of [
    [home],
    [home, home],
    [home, 'oops'],
    Array(6)
      .fill(null)
      .map((_, i) => 'game-' + (i + 1)),
  ])
    assert.equal((await run(comparison(ids))).status, 400)
  assert.equal(checks, 0)
  assert.equal((await run(analysis, 'wp_' + 'c'.repeat(64))).status, 403)
  assert.equal(
    (
      await run(makeRequest(origin, 'find_titles', { q: 'breaking' }, true))
    ).data.result.content[0].text.includes(home),
    true,
  )
  assert.equal(checks, 1)
  const a = await run(analysis)
  assert.equal(a.data.mean, 8)
  assert.equal(a.data.remaining, monthlyLimit - 1)
  assert.equal(a.headers.get('x-watchpeak-remaining'), String(monthlyLimit - 1))
  const b = await run(comparison([home, 'game-1', 'game-2', 'game-3', 'game-4']))
  assert.equal(b.data.remaining, monthlyLimit - 2)
  assert.equal(b.data.titles.length, 5)
  assert.deepEqual(b.data.titles[0].bestEpisode, best)
  assert.equal(b.data.titles[1].score, null)
  const h = makeRequest(origin, 'community_history', { id: home }, true)
  const c = await run(h)
  assert.equal(c.data.result.isError, false)
  const data = JSON.parse(c.data.result.content[0].text)
  assert.equal(data.remaining, monthlyLimit - 3)
  assert.deepEqual(data.observations, obs)
  assert.equal(checks, 4)
  remaining = 0
  assert.equal((await run(analysis)).status, 429)
  const refusal = await run(h)
  assert.equal(refusal.data.result.isError, true)
  assert.equal(JSON.parse(refusal.data.result.content[0].text).status, 429)
})
