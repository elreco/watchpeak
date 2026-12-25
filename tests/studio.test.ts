import { test } from 'node:test'
import assert from 'node:assert/strict'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { parseScores, sequenceStats, comparisonRow, tools, toolNames } from '../shared/studio.ts'
import { makeRequest, snippet } from '../shared/requests.ts'
import { openapi } from '../server/openapi.ts'
import { home } from '../shared/model.ts'

test('Studio distingue une absence de note et une rupture de série', () => {
  assert.deepEqual(parseScores('10, 8.5; -  7.5'), [10, 8.5, null, 7.5])
  for (const str of ['', '0', '- -', '11', '5x', Array(501).fill(7).join(' ')])
    assert.equal(parseScores(str), undefined)
  const stats = sequenceStats([8, 10, null, 9, 9, 9, 3])
  assert.equal(stats.missing, 1)
  assert.equal(stats.mean, 8)
  assert.equal(stats.median, 9)
  assert.equal(stats.count, 6)
  assert.deepEqual(stats.streakAtLeast8, [4, 5, 6])
  assert.deepEqual(stats.bestTrio, { episodes: [4, 5, 6], mean: 9 })
  assert.deepEqual(stats.best, { episode: 2, score: 10 })
  assert.equal(
    stats.distribution.reduce((n, x) => n + x.count, 0),
    6,
  )
  assert.equal(sequenceStats([10, null, 9]).bestTrio, null)
  assert.equal(comparisonRow(home, []).score, null)
  assert.equal(comparisonRow(home, []).bestEpisode, null)
})
test('Les liens de connexion gardent le forfait ou la section Studio et écartent les retours externes', () => {
  assert.equal(
    returnPathAfterLogin('/pricing?lang=en&plan=plus&cycle=year&next=mallory#x'),
    '/pricing?plan=plus&cycle=year&lang=en#plus',
  )
  assert.equal(returnPathAfterLogin('/pricing?plan=studio&cycle=year'), '/pricing?plan=studio#studio')
  assert.equal(returnPathAfterLogin('/pricing?plan=other&cycle=year'), '/pricing')
  assert.equal(
    returnPathAfterLogin('/workspace?checkout=success&lang=it#studio'),
    '/workspace?lang=it#studio',
  )
  assert.equal(returnPathAfterLogin('/workspace#something'), '/workspace')
})
test('La console génère des requêtes reproductibles sans secret dans les exemples', () => {
  const origin = 'https://test.example'
  const query = "a'$(example)"
  const req = makeRequest(origin, 'find_titles', { q: query }, true)
  assert.equal(req.method, 'POST')
  assert.equal(req.url, origin + '/mcp')
  assert.equal(JSON.parse(req.body!).params.arguments.q, query)
  assert.ok(snippet('cURL', req).includes("'" + '"' + "'" + '"' + "'"))
  assert.equal(snippet('cURL', req).includes('Authorization'), false)
  const paid = makeRequest(origin, 'analyze_ratings', { scores: [10, null, 8] }, false)
  assert.deepEqual(JSON.parse(paid.body!), { scores: [10, null, 8] })
  for (const lang of ['cURL', 'JavaScript', 'Python']) assert.match(snippet(lang, paid), /WATCHPEAK_KEY/)
  assert.deepEqual(paid.headers, { 'Content-Type': 'application/json' })
  assert.equal(
    makeRequest(origin, 'community_history', { id: home }, false).url,
    origin + '/v1/history/' + home,
  )
})
test('La référence publiée couvre tous les services et signale les trois outils Studio', () => {
  const spec = openapi('https://test.example')
  assert.equal(Object.keys(spec.paths).length, toolNames.length)
  for (const name of toolNames) {
    const { path, method, paid } = tools[name]
    const route = spec.paths[path.endsWith('/') ? path + '{id}' : path] as Record<
      string,
      { operationId: string; security: unknown[] }
    >
    const op = route[method.toLowerCase()]
    assert.equal(op.operationId, name)
    assert.deepEqual(op.security, paid ? [{ Studio: [] }] : [])
  }
})
test('Les configurations des assistants utilisent un nom de variable et la même URL', async () => {
  const { assistantConfig } = await import('../shared/requests.ts')
  const origin = 'https://test.example'
  for (const client of ['Claude Code', 'Codex']) {
    const free = assistantConfig(origin, client, false)
    const premium = assistantConfig(origin, client, true)
    assert.ok(free.includes(origin + '/mcp'))
    assert.ok(!free.includes('WATCHPEAK_KEY'))
    assert.ok(premium.includes('WATCHPEAK_KEY'))
    if (client === 'Claude Code')
      assert.equal(
        JSON.parse(premium).mcpServers.watchpeak.headers.Authorization,
        'Bearer ${WATCHPEAK_KEY}',
      )
  }
})
