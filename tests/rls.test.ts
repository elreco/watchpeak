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
