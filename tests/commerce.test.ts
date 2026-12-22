import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'

test('Campagnes, droits et quotas restent isolés des votes publics', async () => {
  const pg = new PGlite()
  const uid = (n: number) => '00000000-0000-0000-0000-00000000000' + n
  const as = (n: number) =>
    pg.exec("reset role; set role authenticated; set request.jwt.claim.sub='" + uid(n) + "'")
  const value = async (expr: string) =>
    (await pg.query<{ v: unknown }>('select ' + expr + ' as v')).rows[0].v
  const service = () => pg.exec('reset role; set role service_role')
  try {
    await pg.exec(`
   create role anon; create role authenticated; create role service_role bypassrls;
   create schema auth;
   create table auth.users(id uuid primary key);
   insert into auth.users select ('00000000-0000-0000-0000-00000000000'||i)::uuid from generate_series(1,5) i;
   create function auth.uid() returns uuid language sql stable as $$
     select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema auth to authenticated;`)
    for (const name of ['202612210001_watchpeak', '20261222185718_commerce']) {
      await pg.exec(await readFile('supabase/migrations/' + name + '.sql', 'utf8'))
    }
    await as(1)
    const create = "wp_create_poll('series-tt0903747','Audience',1,7)"
    const poll = "'" + (await value(create)) + "'"
    await assert.rejects(value(create), /Creator required/)
    await assert.rejects(value("wp_set_key(repeat('a',64))"), /Studio required/)
    const sync = (event: string, state: string, rev: number) =>
      value(
        "wp_sync_subscription('" +
          event +
          "','sub','cus','studio','" +
          state +
          "',now()+interval '1 month',false," +
          rev +
          ')',
      )
    await assert.rejects(sync('e', 'active', 0), /permission denied/)
    await pg.exec('select wp_poll_vote(' + poll + ',2,9)')
    await as(2)
    assert.equal(await value('(select count(*)::int from wp_polls)'), 0)
    await pg.exec('update wp_polls set closed=true')
    await assert.rejects(pg.exec('select * from wp_poll_votes'), /permission denied/)
    await assert.rejects(pg.exec('select * from wp_subscriptions'), /permission denied/)
    await assert.rejects(value('wp_poll_vote(' + poll + ',8,4)'), /Vote unavailable/)
    await value('wp_poll_vote(' + poll + ',2,7)')
    await pg.exec('reset role; set role anon; reset request.jwt.claim.sub')
    const data = (await value('wp_poll(' + poll + ')')) as any
    assert.deepEqual(data.scores['2'], { mine: null, mean: 8, count: 2 })
    assert.equal(data.owner, false)
    assert.equal(data.voters, 2)
    assert.equal(await value("(select count(*)::int from wp_scores('series-tt0903747'))"), 0)
    await assert.rejects(value('wp_poll_vote(' + poll + ',2,5)'), /permission denied/)
    await as(1)
    await pg.exec('update wp_polls set closed=true')
    await assert.rejects(value('wp_poll_vote(' + poll + ',2,0)'), /Vote unavailable/)
    await service()
    await pg.exec("insert into wp_customers(user_id,customer_id) values('" + uid(1) + "','cus')")
    assert.equal(await sync('e', 'active', 0), true)
    assert.equal(await sync('e', 'active', 0), true)
    assert.equal(await sync('e2', 'canceled', 0), false)
    await as(1)
    assert.equal(await value("wp_membership()->>'plan'"), 'studio')
    await value(create)
    await value("wp_set_key(repeat('a',64))")
    const consume = (x: string) => value("wp_consume(repeat('" + x + "',64))")
    await assert.rejects(consume('a'), /permission denied/)
    await service()
    assert.equal(await consume('a'), 199999)
    await as(1)
    await value("wp_set_key(repeat('b',64))")
    await service()
    assert.equal(await consume('a'), null)
    assert.equal(await consume('b'), 199998)
    await pg.exec('reset role; update wp_clients set requests=200000')
    assert.equal(await consume('b'), -1)
    await pg.exec("update wp_clients set month=current_date-interval '2 months'")
    assert.equal(await consume('b'), 199999)
    await service()
    assert.equal(await sync('e2', 'canceled', 1), true)
    assert.equal(await consume('b'), null)
    for (let i = 1; i <= 5; i++) {
      await as(i)
      assert.equal(await value("wp_membership()->>'plan'"), 'free')
      await pg.exec("insert into wp_votes(title_id,score) values ('movie-tt1234567',7)")
    }
    await assert.rejects(
      pg.exec("update wp_votes set title_id='movie-tt1234568'"),
      /Immutable vote target/,
    )
    await service()
    assert.equal(Number(await value('(select votes from wp_daily)')), 5)
    await as(1)
    await pg.exec('delete from wp_votes')
    await service()
    assert.equal(await value('(select count(*)::int from wp_daily)'), 0)
  } finally {
    await pg.close()
  }
})
