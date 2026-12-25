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
  const { cached } = await import('../server/network.ts')
  const { picks } = await import('../shared/picks.ts')
  await cached('search:breaking', 60000, async () => picks.filter((p) => p.id === home))
  const { audienceRoute } = await import('../server/audience.ts')
  for (const id of [home, 'game-1']) {
    const stamp = Date.now()
    await cached('detail:' + id, 60000, async () => ({
      id,
      name: 'Title',
      kind: id === home ? 'series' : 'game',
      year: '2008',
      genres: [],
      fetchedAt: new Date(stamp).toISOString(),
      ratings: [
        { source: 'IMDb', value: 9, raw: '9/10', count: 450, url: '', via: 'GraphQL', cacheAt: stamp },
      ],
      episodes: [
        { s: 1, e: 1, name: 'Pilot', scores: { IMDb: 8 }, imdbVotes: 41, cacheAt: { IMDb: stamp } },
      ],
    }))
  }
  const { studioRoute } = await import('../server/studio.ts')
  const { mcp } = await import('../server/mcp.ts')
  const app = express()
  app.use(express.json())
  app.get('/v1/audience/:id', audienceRoute)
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
  assert.equal((await run(list, '')).data.result.tools.length, 3)
  assert.equal((await run(list)).data.result.tools.length, 6)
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
  const options = { id: home, season: 1, source: 'IMDb' }
  const rest = await run(makeRequest(origin, 'audience_ratings', options, false), '')
  const mcpAudience = await run(makeRequest(origin, 'audience_ratings', options, true), '')
  assert.equal(rest.data.average, 9)
  assert.equal(rest.data.episodes[0].ratings[0].votes, 41)
  assert.deepEqual(rest.data, mcpAudience.data.result.structuredContent)
  assert.deepEqual(rest.data, JSON.parse(mcpAudience.data.result.content[0].text))
  for (const query of [
    'source=IGDB+presse',
    'season=1&season=2',
    'offset=1',
    'season=1.5',
    'id=game-1',
    'season=-1',
    'unexpected=true',
  ]) {
    const r = await fetch(origin + '/v1/audience/' + home + '?' + query)
    assert.equal(r.status, 400, query)
  }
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
  const withPlatforms = await run(
    makeRequest(origin, 'compare_titles', { ids: [home, 'game-1'], includeAudience: true }, false),
  )
  assert.equal(withPlatforms.data.titles[0].score, 8.5)
  assert.equal(withPlatforms.data.titles[0].audience.average, 8.75)
  assert.equal(withPlatforms.data.remaining, monthlyLimit - 4)
  remaining = 0
  assert.equal((await run(analysis)).status, 429)
  const refusal = await run(h)
  assert.equal(refusal.data.result.isError, true)
  assert.equal(JSON.parse(refusal.data.result.content[0].text).status, 429)
})
