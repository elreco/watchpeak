import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { prepare, catalog } from '../scripts/legacy-votes.ts'
import { restore } from '../scripts/restore-votes.ts'
import { episodeSourceUrl } from '../shared/providerLinks.ts'
import { scoreSources, home } from '../shared/model.ts'
import { parseTrending, trending } from '../server/trending.ts'
import { scope } from '../shared/share.ts'

const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n
test('Tendances · conserver les deux catégories et leurs relevés sans date limite', async (t) => {
  const key = process.env.TRAKT_CLIENT_ID
  process.env.TRAKT_CLIENT_ID = 'fixture'
  t.after(() => {
    if (key === undefined) delete process.env.TRAKT_CLIENT_ID
    else process.env.TRAKT_CLIENT_ID = key
  })
  const fetcher = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const isShow = url.includes('/shows/')
    return Response.json(
      [{ watchers: 46, [isShow ? 'show' : 'movie']: { title: 'Example', ids: { imdb: 'tt1234567' } } }],
      { headers: { age: isShow ? '1017' : '3700' } },
    )
  })
  const chart = await trending()
  assert.deepEqual(
    chart?.items.map((i) => i.id),
    ['movie-tt1234567', 'series-tt1234567'],
  )
  assert.ok(chart && Date.now() - chart.at >= 3700000)
  assert.equal((await trending())?.at, chart?.at)
  assert.equal(fetcher.mock.calls.length, 2)
})
const src = {
  user_id: id(1),
  media_type: 'tv',
  tmdb_tv_id: 1396,
  rating: 8.7,
  updated_at: '2026-01-02T00:00:00.000Z',
}
const ep = { ...src, season_number: 4, episode_number: 4, movie_id: 0 }
const film = { ...src, media_type: 'movie', tmdb_tv_id: 1234 }
const profiles = [{ id: id(1), is_private: true }]
const item = [4, 4, '2011-08-07', 'Bullet Points', 4]
const mapping = catalog(
  [
    ['tv/1396', [4], 200, 'tt0903747', [item]],
    ['movie/1234', [], 200, 'tt1234567', []],
  ],
  [['1396', 200, 169, 'tt0903747', [[2011, 5, '2011-08-07', 'Bullet Points', 5]]]],
)
const data = {
  profiles,
  title: [src, film],
  episode: [
    ep,
    { ...ep, media_type: 'movie', movie_id: 1234, updated_at: '2026-01-01T00:00:00Z' },
    { ...ep, episode_number: 6 },
  ],
}

test('Import · exact UUID, verified one-to-one override, title vs collection and verified renumbering', () => {
  const plan = prepare(data, [id(2)], [[id(1), id(2)]], [], mapping)
  assert.equal(plan.votes.length, 3)
  assert.ok(plan.votes.every((v) => v.is_private && v.user_id === id(2) && v.score === 8.7))
  assert.deepEqual(
    plan.votes.map((v) => [v.title_id, v.season, v.episode]),
    [
      ['movie-tt1234567', 0, 0],
      [home, 0, 0],
      [home, 2011, 5],
    ],
  )
  assert.equal(plan.report.unmapped, 1)
  assert.equal(plan.report.superseded, 1)
  assert.equal(plan.report.rows, 5)
  assert.throws(() => prepare(data, [id(2)], [], [], mapping), /Unverified/)
  assert.throws(() => prepare(data, [id(1), id(2)], [[id(1), id(2)]], [], mapping), /Conflicting/)
  assert.throws(() => prepare({ ...data, profiles: [] }, [id(1)], [], [], mapping), /Unverified/)
  assert.throws(() => prepare({ ...data, title: [{ ...src, rating: 0.19 }] }, [id(1)], [], [], mapping))
  assert.throws(
    () => catalog([['tv/1396', [], 200, 'tt0903747', []]], [['1396', 200, 169, 'tt1234567', []]]),
    /Ambiguous/,
  )
})

test('Import · weekly releases can cross midnight but never drift by a full episode', () => {
  const weekly = (offset: number, days: number[]) =>
    days.map((d, i) => [offset ? 2026 : 1, i + 1, '2026-03-' + d, 'Episode ' + (offset + i), i + 1])
  const migrate = (target: unknown[][]) =>
    prepare(
      { profiles, title: [], episode: [{ ...ep, season_number: 1, episode_number: 2 }] },
      [id(1)],
      [],
      [],
      catalog(
        [['tv/1396', [1], 200, 'tt0903747', weekly(0, [11, 18, 25])]],
        [['1396', 200, 169, 'tt0903747', target]],
      ),
    )
  const result = migrate(weekly(7, [10, 17, 24]))
  assert.equal(result.votes[0].season, 2026)
  assert.equal(result.votes[0].episode, 2)
  assert.equal(migrate(weekly(7, [10, 17, 25])).report.unmapped, 1)
  assert.equal(migrate(weekly(7, [17, 17, 24])).report.unmapped, 1)
  const streaming = weekly(7, [11, 18, 25]).map(([_, n, day, name, key]) => [
    1,
    Number(n) + 1,
    day,
    name,
    key,
  ])
  assert.equal(migrate(streaming).report.unmapped, 1)
})

test('Import · dry run, retained destination, retry, and no destructive requests', async () => {
  const before = {
    user_id: id(1),
    title_id: home,
    season: 2011,
    episode: 5,
    score: 10,
    is_private: false,
  }
  const plan = { ...prepare(data, [id(1)], [], [before], mapping), project: 'test' }
  assert.equal(plan.report.existing, 1)
  const tables: Record<string, unknown[]> = { wp_votes: [before], wp_vote_archive: [] }
  let writes = 0
  const call = async (table: string, query: string, rows?: unknown[]) => {
    if (rows) {
      writes++
      tables[table].push(...rows)
      return new Response(null, { status: 201 })
    }
    return Response.json(tables[table].slice(Number(new URLSearchParams(query).get('offset'))))
  }
  assert.equal((await restore(plan, call)).pending, 5)
  assert.equal(writes, 0)
  await restore(plan, call, true)
  assert.equal(writes, 2)
  assert.equal((await restore(plan, call, true)).pending, 0)
  assert.equal(writes, 2)
  assert.equal(tables.wp_votes[0], before)
  tables.wp_votes[0] = { ...before, score: 6 }
  await assert.rejects(restore(plan, call, true), /Destination changed/)
  assert.equal(writes, 2)
})

test('Votes · fractions, RLS, privacy, broadcast years, cascades and daily thresholds', async () => {
  const pg = new PGlite()
  try {
    await pg.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$; grant usage on schema auth to authenticated;",
    )
    for (const name of [
      '202612210001_watchpeak',
      '20261222185718_commerce',
      '20261224170137_import_legacy_votes',
      '20261225165807_rating_breakdown',
    ]) {
      await pg.exec(await readFile('supabase/migrations/' + name + '.sql', 'utf8'))
    }
    for (let n = 1; n <= 6; n++) await pg.query('insert into auth.users values($1)', [id(n)])
    const as = async (n: number) =>
      pg.exec("reset role;set role authenticated; set request.jwt.claim.sub='" + id(n) + "'")
    const count = async (table: string) =>
      (await pg.query<{ n: number }>('select count(*)::int as n from ' + table)).rows[0].n
    await pg.exec('set role service_role')
    await pg.query("insert into wp_vote_archive values($1,'movie',1,0,0,0,8.7,now(),'unmapped')", [
      id(1),
    ])
    await pg.query('insert into wp_votes(user_id,title_id,score,is_private) values ($1,$2,0.1,true)', [
      id(1),
      home,
    ])
    await as(1)
    assert.equal(await count('wp_vote_archive'), 1)
    await pg.exec(
      "insert into wp_votes(title_id,season,episode,score) values ('series-tt0903747',2020,4,8.7)",
    )
    await assert.rejects(pg.exec('update wp_votes set score=8.77'), /check constraint/)
    await pg.exec('update wp_votes set score=1.2 where season=0')
    for (let n = 2; n <= 5; n++) {
      await as(n)
      assert.equal(await count('wp_vote_archive'), 0)
      await pg.exec("insert into wp_votes(title_id,score) values ('series-tt0903747',8.4)")
    }
    await pg.exec('reset role')
    assert.equal(await count('wp_daily'), 0)
    await pg.exec('set role anon')
    const breakdown = async () =>
      (
        await pg.query<{ distribution: number[] | null; votes: number }>(
          "select * from wp_score_details('series-tt0903747') order by season",
        )
      ).rows
    assert.equal((await breakdown())[0].distribution, null)
    await as(6)
    await pg.exec("insert into wp_votes(title_id,score) values ('series-tt0903747',8.4)")
    await pg.exec('reset role;set role anon')
    await assert.rejects(pg.exec('select * from wp_vote_archive'), /permission denied/)
    const q = await pg.query<{ score: string; votes: number }>(
      "select * from wp_scores('series-tt0903747') where season=0",
    )
    assert.equal(Number(q.rows[0].score), 8.4)
    assert.equal(Number(q.rows[0].votes), 5)
    const [main, ep] = await breakdown()
    assert.deepEqual(main.distribution?.map(Number), [0, 0, 0, 0, 0, 0, 0, 5, 0, 0])
    assert.equal(ep.distribution, null)
    await assert.rejects(pg.exec('select * from wp_votes'), /permission denied/)
    await pg.exec('reset role')
    assert.equal(
      Number((await pg.query<{ score: string }>('select score from wp_daily')).rows[0].score),
      8.4,
    )
    await pg.query('delete from auth.users where id=$1', [id(1)])
    assert.equal(await count('wp_vote_archive'), 0)
  } finally {
    await pg.close()
  }
})

test('Empty Watch Peak, episode links and trending cards never fabricate votes', () => {
  const scores = { IMDb: 8.5, Trakt: 8, TVmaze: 7.8 }
  assert.deepEqual(scoreSources(scores)[0], ['Watch Peak', undefined])
  assert.equal(Object.keys(scores).length, 3)
  assert.equal(scoreSources({ 'Watch Peak': 10 }).length, 1)
  const title = { id: home, ratings: [], traktSlug: 'breaking-bad' }
  const episode = {
    name: 'Bullet Points',
    s: 4,
    e: 4,
    scores,
    imdbId: 'tt1683084',
    tvmazeUrl: 'https://www.tvmaze.com/episodes/42/bullet-points',
  }
  assert.equal(episodeSourceUrl(title, episode, 'TVmaze'), episode.tvmazeUrl)
  assert.match(episodeSourceUrl(title, episode, 'Trakt')!, /seasons\/4\/episodes\/4$/)
  assert.equal(episodeSourceUrl(title, { ...episode, imdbId: undefined }, 'IMDb'), undefined)
  assert.equal(
    episodeSourceUrl(title, { ...episode, tvmazeUrl: 'javascript:void(0)' }, 'TVmaze'),
    undefined,
  )
  assert.equal(
    scope(new URLSearchParams('source=Watch+Peak'), {
      ...title,
      episodes: [episode],
      name: 'B',
      kind: 'series',
      year: '2008',
      genres: [],
      fetchedAt: new Date().toISOString(),
    }).source,
    'Watch Peak',
  )
  const row = {
    watchers: 18,
    show: {
      title: 'Example',
      year: 1999,
      ids: { imdb: 'tt1234567' },
      images: { poster: ['other.invalid/path'] },
    },
  }
  assert.deepEqual(parseTrending([row, { ...row, watchers: -1 }, { show: null }], 'series'), [
    {
      id: 'series-tt1234567',
      kind: 'series',
      name: 'Example',
      year: '1999',
      poster: undefined,
      watchers: 18,
    },
  ])
})
