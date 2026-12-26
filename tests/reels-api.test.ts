import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import express from 'express'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { newReel } from '../shared/reels.ts'
import { reviewUntil as until, reviewReceipt } from '../server/reelReview.ts'
import { pilotSlots } from '../server/reelPilot.ts'

test('Only three approved musical pilot slots are eligible for the operator and destination', () => {
  const owner = randomUUID(),
    id = randomUUID(),
    now = Date.parse('2026-12-26T23:10:00Z')
  const account = {
    owner,
    instagram_id: '345',
    username: 'watchpeakapp',
    insights: true,
    expires_at: new Date(now + 8 * 86400000).toISOString(),
    sealed_token: 'test',
  }
  const c = {
    ...newReel('en', 'Europe/Paris'),
    mode: 'trending' as const,
    music: 'genre' as const,
    days: [1, 2, 3, 4, 5, 6, 7],
    start: '2026-12-27',
    end: '2026-12-29',
    feed: false,
    caption: '{title} · {score} #WatchPeak',
  }
  process.env.REELS_REVIEW_ACCESS = owner + ':' + now
  process.env.REELS_TEST_POST = [owner, account.instagram_id, randomUUID()].join(':')
  try {
    assert.deepEqual(pilotSlots(account, id, c, now), [])
    process.env.REELS_PILOT = id + ':' + c.start
    assert.deepEqual(
      pilotSlots(account, id, c, now).map((t) => new Date(t).toISOString()),
      [27, 28, 29].map((d) => '2026-12-' + d + 'T17:00:00.000Z'),
    )
    for (const change of [
      { end: '2026-12-30' },
      { music: 'none' as const },
      { feed: true },
      { caption: 'other' },
      { times: ['17:00'] },
      { zone: 'UTC' },
    ])
      assert.deepEqual(pilotSlots(account, id, { ...c, ...change }, now), [])
    assert.deepEqual(pilotSlots(account, randomUUID(), c, now), [])
    assert.deepEqual(pilotSlots({ ...account, instagram_id: '123' }, id, c, now), [])
    assert.deepEqual(pilotSlots({ ...account, owner: randomUUID() }, id, c, now), [])
    assert.deepEqual(pilotSlots(account, id, c, now + 7 * 86400000), [])
  } finally {
    delete process.env.REELS_PILOT
    delete process.env.REELS_TEST_POST
    delete process.env.REELS_REVIEW_ACCESS
  }
})

test('Review seats isolate the owner, one-shot receipt, destination and approved content', () => {
  const owner = randomUUID(),
    reviewer = randomUUID(),
    post = randomUUID(),
    external = randomUUID(),
    start = Date.now() - 1
  const a = {
    owner,
    instagram_id: '345',
    username: 'watchpeakapp',
    insights: true,
    expires_at: new Date(start + 600000).toISOString(),
    sealed_token: 'test',
  }
  const c = {
    ...newReel('en', 'Europe/Paris'),
    mode: 'trending' as const,
    feed: false,
    caption: '{title} · {score} #WatchPeak',
  }
  process.env.REELS_REVIEW_ACCESS = owner + ':' + start
  process.env.REELS_META_REVIEW = [reviewer, start, external].join(':')
  try {
    assert.equal(reviewReceipt(a, c), null)
    process.env.REELS_TEST_POST = [owner, a.instagram_id, post].join(':')
    assert.equal(reviewReceipt(a, c), post)
    assert.equal(reviewReceipt(a, { ...c, rank: 1 }), post)
    for (const change of [
      { rank: 2 },
      { duration: 10 as const },
      { locale: 'fr' as const },
      { feed: true },
      { caption: 'different' },
      { hook: 'changed' },
    ])
      assert.equal(reviewReceipt(a, { ...c, ...change }), null)
    assert.equal(reviewReceipt({ ...a, instagram_id: '999' }, c), null)
    assert.equal(reviewReceipt({ ...a, owner: reviewer }, c), null)
    assert.equal(
      reviewReceipt({ ...a, owner: reviewer, instagram_id: '456', username: 'other' }, c),
      external,
    )
    assert.equal(until(reviewer, start + 365 * 86400000), null)
    assert.equal(until(reviewer, start - 1), null)
    assert.equal(until(owner, start + 7 * 86400000), null)
  } finally {
    delete process.env.REELS_REVIEW_ACCESS
    delete process.env.REELS_META_REVIEW
    delete process.env.REELS_TEST_POST
  }
})

test('Studio HTTP · brouillon privé, abonnement, destination, activation, pause et suppression', async () => {
  const app = express(),
    store = express()
  const user = randomUUID(),
    other = randomUUID()
  let premium = false
  const profile = {
    owner: user,
    instagram_id: '12345',
    username: 'demo',
    insights: true,
    expires_at: new Date(Date.now() + 3600000).toISOString(),
    sealed_token: 'must-not-leak',
  }
  const jobs = new Map<string, Record<string, unknown>>()
  store.use(express.json())
  store.get('/auth/v1/user', (req, res) =>
    res.json({ id: req.headers.authorization === 'Bearer member' ? user : other }),
  )
  store.post('/rest/v1/rpc/wp_reel_paid', (req, res) => res.json(premium && req.body.member === user))
  store.get('/rest/v1/wp_reel_accounts', (req, res) =>
    res.json(req.query.owner === 'eq.' + user ? [profile] : []),
  )
  store.get('/rest/v1/wp_reel_events', (_, res) => res.json([]))
  store.get('/rest/v1/wp_reel_jobs', (req, res) =>
    res.json([...jobs.values()].filter((j) => req.query.owner === 'eq.' + j.owner)),
  )
  store.post('/rest/v1/wp_reel_jobs', (req, res) => {
    const id = randomUUID()
    jobs.set(id, { ...req.body, id })
    res.json({ id })
  })
  store.all('/rest/v1/wp_reel_jobs', (req, res) => {
    const j = [...jobs.values()].find((row) =>
      ['owner', 'id', 'revision'].every((k) => req.query[k] === 'eq.' + row[k]),
    )
    if (j) {
      if (req.method === 'PATCH') Object.assign(j, req.body)
      if (req.method === 'DELETE') jobs.delete(String(j.id))
    }
    res.json(j ? [{ id: j.id }] : [])
  })
  const back = store.listen(0, '127.0.0.1')
  const front = app.listen(0, '127.0.0.1')
  const url = (s: typeof front) => 'http://127.0.0.1:' + (s.address() as AddressInfo).port
  try {
    await Promise.all([once(back, 'listening'), once(front, 'listening')])
    const origin = 'https://studio.example'
    Object.assign(process.env, {
      PUBLIC_URL: origin,
      SUPABASE_URL: url(back),
      SUPABASE_SECRET_KEY: 'local-test',
      INSTAGRAM_APP_ID: 'example',
      INSTAGRAM_APP_SECRET: 'test',
      REELS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    })
    const { reels, reviewUntil } = await import('../server/reels.ts')
    app.use(express.json(), reels)
    const request = (path: string, data?: object, member = 'member', from = origin) =>
      fetch(url(front) + path, {
        method: data ? 'POST' : 'GET',
        headers: {
          Origin: from,
          'Content-Type': 'application/json',
          ...(member ? { Authorization: 'Bearer ' + member } : {}),
        },
        body: data ? JSON.stringify(data) : undefined,
      })
    const config = { ...newReel('fr', 'UTC'), name: 'Demo' }
    const draft = { config, activate: false }
    assert.equal((await request('/save', draft, '')).status, 401)
    assert.equal((await request('/save', draft, 'member', 'https://invalid.example')).status, 403)
    assert.equal((await request('/save', draft)).status, 403)
    const start = Date.now() - 1000
    const end = start + 7 * 86400000
    process.env.REELS_REVIEW_ACCESS = user + ':' + start
    try {
      assert.equal(reviewUntil(user, start - 1), null)
      assert.equal(reviewUntil(user, start), end)
      assert.equal(reviewUntil(user, end - 1), end)
      assert.equal(reviewUntil(user, end), null)
      assert.equal(reviewUntil(other, start), null)
      const dashboard = await (await request('/')).json()
      assert.equal(dashboard.paid, false)
      assert.equal(dashboard.reviewUntil, end)
      assert.equal((await request('/login', {})).status, 200)
      assert.equal((await request('/login', {}, 'other')).status, 403)
      assert.equal((await request('/save', draft, 'other')).status, 403)
      assert.equal((await request('/save', { ...draft, activate: true, target: '12345' })).status, 403)
      assert.equal((await request('/insights', { id: randomUUID() })).status, 403)
      assert.equal((await request('/save', draft)).status, 200)
      assert.equal([...jobs.values()][0].status, 'draft')
      jobs.clear()
      process.env.REELS_REVIEW_ACCESS = user + ':' + (start - 7 * 86400000)
      assert.equal((await request('/login', {})).status, 403)
      assert.equal((await request('/save', draft)).status, 403)
    } finally {
      delete process.env.REELS_REVIEW_ACCESS
    }
    premium = true
    assert.equal((await request('/save', { ...draft, activate: true, target: '54321' })).status, 409)
    const created = await request('/save', draft)
    assert.equal(created.status, 200)
    const { id } = await created.json()
    const job = jobs.get(id)!
    assert.equal(job.status, 'draft')
    assert.equal(job.next_at, null)
    const summary = await (await request('/')).json()
    assert.equal(summary.jobs.length, 1)
    assert.equal(summary.account.username, 'demo')
    assert.equal(summary.account.sealed_token, undefined)
    assert.deepEqual((await (await request('/', undefined, 'other')).json()).jobs, [])
    const edit = { id, revision: job.revision }
    assert.equal((await request('/delete', edit, 'other')).status, 409)
    assert.equal((await request('/save', { edit, config, activate: true, target: '12345' })).status, 200)
    assert.equal(job.status, 'active')
    assert.ok(Date.parse(String(job.next_at)) > Date.now())
    assert.equal((await request('/pause', edit)).status, 409)
    premium = false
    assert.equal((await request('/pause', { id, revision: job.revision })).status, 200)
    assert.equal(job.next_at, null)
    assert.equal((await request('/delete', { id, revision: job.revision })).status, 200)
    assert.equal(jobs.size, 0)
  } finally {
    front.close()
    back.close()
  }
})
