import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flyVisitor } from '../server/ingress.ts'
import { publicPageKey, publicRender } from '../server/publicRender.ts'

test('Fly separates visitors only through a known Cloudflare edge', () => {
  const visitor = '192.0.2.45'
  assert.equal(flyVisitor('172.64.1.1', visitor), visitor)
  assert.equal(flyVisitor('2606:4700::1', '2001:db8::1'), '2001:db8::1')
  assert.equal(flyVisitor('172.64.1.1', 'invalid'), '172.64.1.1')
  assert.equal(flyVisitor('172.64.1.1', '198.51.100.1, 192.0.2.2'), '172.64.1.1')
  assert.equal(flyVisitor('203.0.113.1', visitor), '203.0.113.1')
  assert.equal(flyVisitor(undefined, visitor), undefined)
})

test('Only public home and title routes without custom filters share HTML', () => {
  const key = (s: string) => {
    const url = new URL(s, 'https://example.com')
    return publicPageKey(url.pathname, url.searchParams)
  }
  assert.notEqual(key('/?lang=en'), key('/?lang=fr'))
  assert.ok(key('/title/series-tt0903747?lang=en'))
  for (const route of [
    '/studio',
    '/auth/callback',
    '/?code=x',
    '/profile',
    '/title/series-tt0903747?season=1',
    '/?lang=en&lang=fr',
    '/api',
    '/offline',
  ])
    assert.equal(key(route), undefined)
})

test('Simultaneous renders coalesce and expire, failed or oversized results are retried', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const page = { html: 'grid', status: 200, public: true, language: 'en' }
  let calls = 0
  const load = async () => {
    calls++
    return page
  }
  await Promise.all([publicRender('a', load), publicRender('a', load)])
  await publicRender('a', load)
  assert.equal(calls, 1)
  t.mock.timers.tick(20001)
  await publicRender('a', load)
  assert.equal(calls, 2)
  for (const key of [undefined, 'bad', 'large', 'private', 'failure']) {
    if (key === 'failure')
      await assert.rejects(
        publicRender(key, async () => {
          throw Error('offline')
        }),
      )
    else
      await publicRender(key, async () => ({
        ...page,
        public: key !== 'private',
        html: key === 'large' ? 'x'.repeat(524289) : 'other',
        status: key === 'bad' ? 503 : 200,
      }))
    assert.equal((await publicRender(key, load)).html, 'grid')
  }
  assert.equal(calls, 7)
})
