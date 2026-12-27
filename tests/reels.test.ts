import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { newReel, nextRuns, pickTrend, reelContent } from '../shared/reels.ts'
import type { Title } from '../shared/model.ts'
import { recordings, trackFor, tracks, matchesMood, filters } from '../shared/reelMusic.ts'
import { shareSVG } from '../server/share.ts'
import { createHash } from 'node:crypto'

const rule = {
  ...newReel('fr', 'Europe/Paris', new Date('2026-03-20T08:00:00Z')),
  name: 'Dimanche',
  days: [7],
  times: ['02:30'],
}
const film = { kind: 'movie', name: 'Film', year: '2000', id: 'movie-tt1234567' } as const
const series: Title = {
  kind: 'series',
  name: 'Série',
  year: '2025',
  id: rule.titleId,
  genres: [],
  ratings: [],
  episodes: [
    { s: 1, e: 1, name: 'Pilot', scores: { IMDb: 8, Trakt: 7 } },
    { s: 2, e: 1, name: 'Return', scores: { IMDb: 9 } },
  ],
  fetchedAt: new Date().toISOString(),
}
test('Reels · heure locale, été et hiver, bornes inclusives et envoi ponctuel', () => {
  const after = Date.parse('2026-03-21T18:00Z')
  const run = (c = rule, now = after) => nextRuns(c, now, 2).map((t) => new Date(t).toISOString())
  assert.deepEqual(run(), ['2026-03-22T01:30:00.000Z', '2026-04-05T00:30:00.000Z'])
  assert.deepEqual(run(rule, Date.parse('2026-10-25T00:30Z')), [
    '2026-11-01T01:30:00.000Z',
    '2026-11-08T01:30:00.000Z',
  ])
  assert.deepEqual(run({ ...rule, start: '2026-03-22', end: '2026-03-22', times: ['15:00', '13:00'] }), [
    '2026-03-22T12:00:00.000Z',
    '2026-03-22T14:00:00.000Z',
  ])
  assert.deepEqual(run({ ...rule, repeat: false, start: '2026-03-24' }), ['2026-03-24T01:30:00.000Z'])
  assert.deepEqual(run({ ...rule, repeat: false }), [])
  assert.deepEqual(run({ ...rule, zone: 'Asia/Kathmandu', repeat: false, start: '2026-03-22' }), [
    '2026-03-21T20:45:00.000Z',
  ])
})
test('Reels · une programmation anglaise conserve le titre original et les libellés anglais', () => {
  const c = {
    ...rule,
    locale: 'en' as const,
    mode: 'trending' as const,
    caption: '{title} · {score} #WatchPeak',
  }
  const result = reelContent(
    c,
    { ...series, originalName: 'Original Series' },
    'https://www.watchpeak.app',
    1,
  )
  assert.equal(result.settings.hook, '#1 · Trending now')
  assert.match(result.caption, /^Original Series · [\d.]+\/10 #WatchPeak$/)
})
test('Reels · rotation limitée au classement et à la catégorie demandés', () => {
  const feed = { items: [{ ...series, watchers: 2 }], daily: [film, series], at: Date.now() }
  assert.equal(pickTrend(rule, feed)?.card.id, series.id)
  assert.equal(pickTrend(rule, feed, series.id)?.card.id, film.id)
  assert.equal(pickTrend({ ...rule, chart: 'TMDB' }, feed)?.card.id, film.id)
  assert.equal(pickTrend({ ...rule, category: 'movie', chart: 'Trakt' }, feed), undefined)
  assert.equal(pickTrend({ ...rule, category: 'movie' }, feed, film.id), undefined)
  assert.equal(pickTrend({ ...rule, rank: 3 }, feed), undefined)
})
test('Reels · légende calculée sur la sélection exacte, pas de substitution si indisponible', () => {
  const opts = {
    ...rule,
    caption: '{title} {source} {rank} {score} {best} {url}',
    season: 2,
    source: 'IMDb',
  }
  const out = reelContent(opts, series, 'https://watchpeak.app', 2)
  assert.equal(out.valid, true)
  assert.match(out.caption, /Série IMDb #2 9\.0\/10 .* https:\/\/watchpeak.app\/title\//)
  for (const change of [
    { source: 'Trakt' },
    { season: 3 },
    { page: 7 },
    { caption: 'a'.repeat(2201) },
    { caption: '#a '.repeat(31) },
  ])
    assert.equal(reelContent({ ...opts, ...change }, series, '', 2).valid, false)
  assert.equal(reelContent(opts, series, '').valid, false)
  assert.equal(reelContent(rule, { ...series, cached: true }, '').valid, false)
  assert.equal(
    reelContent(
      rule,
      { ...series, imdbDaily: { personal: true, runDate: '2026-01-01', publishedAt: 1 } },
      '',
    ).valid,
    false,
  )
})
test('Music uses the actual title genre, credits the excerpt and respects caption limits', () => {
  const c = { ...rule, music: 'genre' as const, caption: '{title}' }
  const fantasy = reelContent(c, { ...series, genres: ['Fantastique', 'Aventure'] }, '')
  assert.ok(matchesMood(fantasy.settings.track!, 'Fantastique'))
  assert.match(fantasy.caption, /Scott Buckley \(excerpt\)/)
  assert.match(fantasy.caption, /creativecommons.org\/licenses\/by\/4.0\//)
  assert.ok(
    matchesMood(reelContent(c, { ...series, genres: ['Thriller'] }, '').settings.track!, 'Thriller'),
  )
  assert.ok(
    matchesMood(
      reelContent(c, { ...series, genres: ['Science-fiction'] }, '').settings.track!,
      'Action',
    ),
  )
  assert.ok(tracks.length >= 268)
  for (const mood of filters) assert.ok(tracks.filter((track) => matchesMood(track, mood)).length >= 3)
  assert.notEqual(
    trackFor('genre', '2026-12-27', ['Action']),
    trackFor('genre', '2026-12-28', ['Action']),
  )
  assert.doesNotMatch(
    shareSVG(fantasy.title, fantasy.params, {}, fantasy.settings),
    /Scott Buckley|CC BY|creativecommons|scottbuckley/i,
  )
  assert.equal(reelContent({ ...c, caption: 'x'.repeat(2190) }, series, '').valid, false)
  assert.equal(reelContent({ ...c, music: 'none' }, series, '').caption, series.name)
  assert.throws(() => trackFor('unknown' as never, '2026-03-28'), /audio/)
})
test('Large Reel heatmaps keep a readable excerpt and all episodes remain reachable', () => {
  const c = { ...rule, locale: 'en' as const, music: 'genre' as const }
  const large = {
    ...series,
    episodes: Array.from({ length: 38 * 24 }, (_, i) => ({
      ...series.episodes[0],
      s: 1 + Math.floor(i / 24),
      e: 1 + (i % 24),
    })),
  }
  const first = reelContent(c, large, '')
  const cells = new Set<string>()
  assert.ok(first.model.grid.total > 1)
  assert.match(shareSVG(large, first.params, {}, first.settings), /Excerpt 1\//)
  for (let page = 1; page <= first.model.grid.total; page++) {
    const r = reelContent({ ...c, page }, large, '')
    assert.equal(r.model.score, first.model.score)
    for (const p of r.model.grid.panels) {
      assert.ok(p.columns.length <= 10 && p.lines.length <= 11)
      for (const row of p.lines) for (const e of row.cells) if (e) cells.add(e.s + 'x' + e.e)
    }
  }
  assert.equal(cells.size, large.episodes.length)
})
process.env.INSTAGRAM_APP_ID = '1234'
test('Reels · catalogue CC BY, rotation par jour local et trois envois à 18 h', async () => {
  const c = {
    ...rule,
    music: 'daily' as const,
    times: ['18:00'],
    days: [1, 2, 3, 4, 5, 6, 7],
    start: '2026-03-28',
    end: '2026-03-30',
  }
  const slots = nextRuns(c, Date.parse('2026-03-27'), 5)
  assert.deepEqual(
    slots.map((t) => new Date(t).toISOString()),
    ['2026-03-28T17:00:00.000Z', '2026-03-29T16:00:00.000Z', '2026-03-30T16:00:00.000Z'],
  )
  const choices = slots.map((t) => reelContent(c, series, '', 1, t).settings.track)
  assert.equal(new Set(choices).size, 3)
  assert.equal(reelContent(c, series, '', 1, Date.parse('2026-03-29T22:15Z')).model.track, choices[2])
  assert.equal(reelContent(rule, series, '').model.track, undefined)
  assert.equal(trackFor('none', ''), undefined)
  for (const track of tracks) {
    assert.equal(reelContent({ ...c, music: track }, series, '').model.track, track)
    const bytes = await readFile(new URL('../public/music/' + track + '.mp3', import.meta.url))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), recordings[track].sha256)
  }
})
process.env.INSTAGRAM_APP_SECRET = 'test-only'
process.env.REELS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
process.env.PUBLIC_URL = 'https://watchpeak.example'
test('Reels · schéma strict et plafonds serveur', async () => {
  const { configSchema } = await import('../server/reels.ts')
  assert.ok(configSchema.safeParse(rule).success)
  for (const music of ['none', 'daily', 'genre', ...tracks])
    assert.ok(configSchema.safeParse({ ...rule, music }).success)
  for (const change of [
    { music: '../../file' },
    { music: 'https://example.com/song' },
    { owner: 'a' },
    { days: [] },
    { times: ['25:00'] },
    { zone: 'Not/aZone' },
    { times: ['08:30', '08:30'] },
    { repeat: false, times: ['12:00', '13:00'] },
    { rank: 11 },
    { mode: 'trending', season: 2 },
    { start: '2025-02-31' },
  ])
    assert.equal(configSchema.safeParse({ ...rule, ...change }).success, false)
})
test('Reels · échange OAuth, secret isolé, publication simulée, métriques privées et échec ambigu', async (t) => {
  const ig = await import('../server/instagram.ts')
  const calls: string[] = []
  const names: (string | null)[] = []
  const queue: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, options: RequestInit) => {
    calls.push(new URL(input).pathname)
    if (input.endsWith('/media')) {
      const form = options.body as URLSearchParams
      assert.equal(form.get('media_type'), 'REELS')
      names.push(form.get('audio_name'))
      assert.equal(form.get('share_to_feed'), 'false')
      assert.equal(form.get('video_url'), 'https://watchpeak.example/video')
    }
    const body = queue.shift()
    if (body === null) throw Error('offline')
    return Response.json(body)
  })
  const login = new URL(ig.loginUrl('nonce'))
  assert.equal(login.searchParams.get('state'), 'nonce')
  queue.push(
    { access_token: 'short' },
    { access_token: 'long', expires_in: 5184000 },
    { user_id: '987', username: 'studio' },
  )
  const account = await ig.connect('code', 'first')
  assert.equal(ig.access(account), 'long')
  assert.throws(() => ig.access({ ...account, owner: 'second' }))
  assert.throws(() => ig.access({ ...account, instagram_id: '1' }))
  assert.throws(() => ig.access({ ...account, expires_at: new Date(0).toISOString() }))
  const send = (ok: boolean, audioName?: string) =>
    ig.publish(account, 'https://watchpeak.example/video', 'caption', false, async () => ok, {
      pause: async () => {},
      audioName,
    })
  const finished = { status_code: 'FINISHED' }
  queue.push({ id: '100' }, finished)
  await assert.rejects(send(false), /cancelled/)
  assert.ok(!calls.some((path) => path.endsWith('media_publish')))
  queue.push({ id: '101' }, { status_code: 'IN_PROGRESS' }, finished, { id: '200' })
  assert.equal(await send(true, recordings.titan.name), '200')
  assert.deepEqual(names, [null, recordings.titan.name])
  queue.push({
    data: [
      { name: 'views', values: [{ value: 40 }] },
      { name: 'reach', total_value: { value: 0 } },
      { name: 'unexpected', values: [{ value: 12 }] },
    ],
  })
  assert.deepEqual(await ig.insights(account, '200'), { views: 40, reach: 0 })
  queue.push({ id: '103' }, finished, null)
  await assert.rejects(send(true), /uncertain/)
  assert.equal(calls.filter((path) => path.endsWith('media_publish')).length, 2)
  assert.equal(queue.length, 0)
})
test('Reels SQL · droits privés et un seul envoi sur la révision payée et confirmée', async () => {
  const pg = new PGlite()
  try {
    await pg.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create table wp_customers(user_id uuid,customer_id text);
 create table wp_subscriptions(customer_id text,plan text,status text,paid_until timestamptz);
 grant select on wp_customers,wp_subscriptions to service_role;
 insert into auth.users values(gen_random_uuid());
 insert into wp_customers select id,'test' from auth.users;
 insert into wp_subscriptions values('test','plus','active',now()+interval '1 day');
 `)
    await pg.exec(await readFile('supabase/migrations/20261226013000_instagram_reels.sql', 'utf8'))
    await pg.exec(`
 insert into wp_reel_accounts(owner,instagram_id,username,sealed_token,expires_at) select id,'42','demo','sealed',now()+interval '1 day' from auth.users;
 insert into wp_reel_jobs(owner,instagram_id,config,status,next_at,lock_until) select id,'42','{}','active',now(),now()+interval '5 minutes' from auth.users;
 insert into wp_reel_events(owner,schedule_id,scheduled_at,name,instagram_id,username,status) select owner,id,next_at,'test','42','demo','preparing' from wp_reel_jobs;
 `)
    for (const role of ['anon', 'authenticated']) {
      await pg.exec('set role ' + role)
      for (const table of ['accounts', 'jobs', 'events', 'wake'])
        await assert.rejects(pg.query('select * from wp_reel_' + table), /permission denied/)
      await assert.rejects(pg.query('select wp_reel_paid(gen_random_uuid())'), /permission denied/)
      await pg.exec('reset role')
    }
    const gate = async (rev = 'j.revision') => {
      await pg.exec('set role service_role')
      const result = await pg.query<{ ok: boolean }>(
        'select wp_reel_publish_gate(e.id,' + rev + ') as ok from wp_reel_events e, wp_reel_jobs j',
      )
      await pg.exec('reset role')
      return result.rows[0].ok
    }
    assert.equal(await gate('gen_random_uuid()'), false)
    await pg.exec("update wp_subscriptions set status='expired'")
    assert.equal(await gate(), false)
    await pg.exec(
      "update wp_subscriptions set status='active';update wp_reel_accounts set instagram_id='43'",
    )
    assert.equal(await gate(), false)
    await pg.exec("update wp_reel_accounts set instagram_id='42'")
    assert.equal(await gate(), true)
    assert.equal(await gate(), false)
  } finally {
    await pg.close()
  }
})

test('Reels · le rendu et la synchronisation IMDb ne se superposent pas', async () => {
  const { tryMediaTask } = await import('../server/mediaTask.ts')
  assert.equal(
    await tryMediaTask(async () => {
      assert.equal(await tryMediaTask(async () => assert.fail('two heavy tasks')), false)
    }),
    true,
  )
  await assert.rejects(
    tryMediaTask(async () => {
      throw Error('interrupted')
    }),
    /interrupted/,
  )
  assert.equal(await tryMediaTask(async () => {}), true)
})
