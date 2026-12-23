import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'

test('Supabase RLS · deux utilisateurs isolés, une moyenne anonyme', async () => {
  const pg = new PGlite()
  try {
    const first = '00000000-0000-0000-0000-000000000001'
    const other = '00000000-0000-0000-0000-000000000002'
    await pg.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${first}'),('${other}');
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated;
 `)
    await pg.exec(await readFile('supabase/migrations/202612210001_watchpeak.sql', 'utf8'))
    const rate = (v: number) =>
      pg.exec("insert into wp_votes(title_id,score) values ('series-tt0903747'," + v + ')')
    await pg.exec("set role authenticated; set request.jwt.claim.sub='" + first + "'")
    await rate(9)
    await assert.rejects(rate(8), /duplicate key/)
    await assert.rejects(
      pg.exec("insert into wp_votes(title_id,score,season,episode) values ('movie-tt1234567',7,1,1)"),
      /check constraint/,
    )
    await pg.exec("set request.jwt.claim.sub='" + other + "'")
    assert.equal((await pg.query('select * from wp_votes')).rows.length, 0)
    await pg.exec('delete from wp_votes')
    await assert.rejects(rate(11), /check constraint/)
    await rate(7)
    await assert.rejects(pg.exec("update wp_votes set user_id='" + first + "'"), /row-level security/)
    await pg.exec('reset role; set role anon')
    await assert.rejects(pg.query('select * from wp_votes'), /permission denied/)
    const result = await pg.query<{ score: string; votes: number }>(
      "select * from wp_scores('series-tt0903747')",
    )
    assert.equal(Number(result.rows[0].score), 8)
    assert.equal(Number(result.rows[0].votes), 2)
    assert.deepEqual(Object.keys(result.rows[0]), ['season', 'episode', 'score', 'votes'])
  } finally {
    await pg.close()
  }
})

test('Ma liste · accès privé, synchronisation incrémentale, conflits, changement de compte et suppression en cascade', async () => {
  const pg = new PGlite()
  const owner = '00000000-0000-0000-0000-000000000001'
  const other = '00000000-0000-0000-0000-000000000002'
  try {
    await pg.exec(`
 create role anon; create role authenticated;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${owner}'),('${other}');
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated;`)
    await pg.exec(await readFile('supabase/migrations/20261223161500_private_watchlist.sql', 'utf8'))
    const sync = async (uid: string, changes: unknown[] = [], revision?: string) =>
      (
        await pg.query<{ result: { revision: string; items: { id: string; name: string }[] } }>(
          'select wp_sync_list($1::uuid, $2::jsonb, $3::text) as result',
          [uid, JSON.stringify(changes), revision ?? null],
        )
      ).rows[0].result
    const a = {
      id: 'series-tt0903747',
      name: 'Breaking Bad',
      year: '2008',
      poster: 'https://static.tvmaze.com/a.jpg',
    }
    const b = { id: 'movie-tt0816692', name: 'Interstellar', year: '2014' }
    await pg.exec('set role anon')
    await assert.rejects(sync(owner), /permission denied/)
    await assert.rejects(pg.query('select * from wp_saved_titles'), /permission denied/)
    await pg.exec("reset role;set role authenticated;set request.jwt.claim.sub='" + owner + "'")
    const first = await sync(owner, [a])
    assert.equal(first.items[0].name, a.name)
    assert.equal((await sync(owner, [a], first.revision)).items, null)
    const second = await sync(owner, [b])
    assert.deepEqual(
      second.items.map((x) => x.id),
      [b.id, a.id],
    )
    await assert.rejects(
      sync(owner, [
        { ...a, remove: true },
        { id: 'invalid', name: 'bad' },
      ]),
      /check constraint/,
    )
    assert.equal((await sync(owner)).items.length, 2)
    await assert.rejects(
      sync(owner, [{ id: 'game-3', name: 'wrong', poster: 'javascript:foo' }]),
      /check constraint/,
    )
    await assert.rejects(sync(owner, Array(101).fill(b)), /Invalid batch/)
    await pg.exec("set request.jwt.claim.sub='" + other + "'")
    assert.deepEqual((await sync(other)).items, [])
    await assert.rejects(sync(owner, [{ id: a.id, remove: true }]), /Wrong account/)
    await assert.rejects(
      pg.query("insert into wp_saved_titles(user_id,title_id,name) values ($1,'game-1','B')", [owner]),
      /row-level security/,
    )
    await pg.exec('delete from wp_saved_titles')
    assert.deepEqual(
      (await sync(other, [a])).items.map((x) => x.id),
      [a.id],
    )
    await pg.exec("set request.jwt.claim.sub='" + owner + "'")
    const result = await sync(owner, [{ id: a.id, remove: true }], first.revision)
    assert.deepEqual(
      result.items.map((x) => x.id),
      [b.id],
    )
    assert.equal((await sync(owner, [], result.revision)).items, null)
    await pg.exec("reset role;delete from auth.users where id='" + owner + "'")
    assert.deepEqual((await pg.query('select user_id from wp_saved_titles')).rows, [{ user_id: other }])
  } finally {
    await pg.close()
  }
})
