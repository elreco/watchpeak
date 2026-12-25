import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import assert from 'node:assert/strict'
import { home } from '../shared/model.ts'
import { cardPath } from '../shared/share.ts'

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8080')
const key = process.env.WATCHPEAK_API_KEY
const headers: Record<string, string> = key ? { Authorization: 'Bearer ' + key } : {}
async function request(path: string) {
  const res = await fetch(new URL(path, base), { headers, signal: AbortSignal.timeout(25000) })
  assert.ok(res.ok, path + ' returned ' + res.status)
  return res.json()
}
const titles = [home, 'movie-tt0816692', 'game-1245620', 'anime-16498']
for (const id of titles) {
  const title = await request('/ui/title/' + id)
  console.log(title.name, title.ratings.map((r: any) => r.source).join(', '), title.episodes.length)
  assert.equal(title.id, id)
  assert.ok(title.ratings.length > 0)
  if (id === home) assert.equal(title.episodes.length, 62)
  if (id.startsWith('anime-')) assert.equal(title.episodes.length, 25)
}
const standing = await request('/ui/standing/' + home)
assert.equal(standing.id, home)
assert.deepEqual(standing.episodes, [])
const card = await fetch(new URL(cardPath(home) + '?season=5', base), {
  signal: AbortSignal.timeout(25000),
})
assert.equal(card.headers.get('content-type'), 'image/png')
assert.match(card.headers.get('cache-control') ?? '', /no-store/)
const png = Buffer.from(await card.arrayBuffer())
assert.equal(png.readUInt32BE(16), 1200)
assert.equal(png.readUInt32BE(20), 630)
assert.ok((await request('/ui/search?q=frieren')).some((t: any) => t.kind === 'anime'))
assert.equal((await request('/v1/titles?q=breaking'))[0].id, home)
const scores = await request('/v1/ratings/' + home)
assert.equal(scores.source, 'Watch Peak')
assert.ok(!JSON.stringify(scores).includes('user_id'))
const audience = await request('/v1/audience/' + home + '?season=1')
assert.equal(audience.episodes.length, 7)
assert.equal(audience.ratings[0].source, 'Watch Peak')
assert.doesNotMatch(JSON.stringify(audience), /presse|user_id/i)
const mcp = new Client({ name: 'watchpeak-smoke', version: '1.0' })
await mcp.connect(new StreamableHTTPClientTransport(new URL('/mcp', base), { requestInit: { headers } }))
try {
  const { tools } = await mcp.listTools()
  assert.deepEqual(
    tools.map((t) => t.name),
    ['find_titles', 'community_ratings', 'audience_ratings'],
  )
  for (const [name, args] of [
    ['find_titles', { q: 'breaking' }],
    ['community_ratings', { id: home }],
    ['audience_ratings', { id: home, season: 1 }],
  ] as const) {
    const result = await mcp.callTool({ name, arguments: args })
    assert.ok(!result.isError)
    if (name === 'audience_ratings') {
      const data = result.structuredContent as Record<string, unknown>
      assert.equal(data.id, home)
      assert.deepEqual(data.seasons, audience.seasons)
    }
    const content = result.content as Array<{ text: string }>
    assert.equal(
      JSON.parse(content[0].text)[name === 'find_titles' ? 0 : 'id']?.id ??
        JSON.parse(content[0].text).id,
      home,
    )
  }
  console.log('Search, REST, MCP OK')
} finally {
  await mcp.close()
}
