import { avatars, avatarKey } from '../shared/avatars.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { prepareComments } from '../scripts/legacy-comments.ts'
import { catalog } from '../scripts/legacy-votes.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { discussionHash, discussionRoute, isMemberPath, memberPath } from '../shared/social.ts'

const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n
const title = 'series-tt0903747'
test('Communauté · comptes, isolation des notes, discussions, réactions, import et retrait', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(`
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;`)
  for (const f of (await readdir('supabase/migrations')).filter((f) => /^\d+_\w+\.sql$/.test(f)).sort())
    await db.exec(await readFile('supabase/migrations/' + f, 'utf8'))
  for (let n = 1; n < 5; n++) await db.query('insert into auth.users values($1)', [id(n)])
  const as = (n: number) =>
    db.exec(
      'reset role; set role ' +
        (n ? 'authenticated' : 'anon') +
        "; set request.jwt.claim.sub='" +
        (n ? id(n) : '') +
        "'",
    )
  const call = async (rpc: string, op: string, args: object = {}) =>
    (await db.query<{ r: any }>('select ' + rpc + '($1,$2::jsonb) r', [op, JSON.stringify(args)]))
      .rows[0].r
  const read = (op: string, args?: object) => call('wp_community_page', op, args)
  const write = (op: string, args?: object) => call('wp_community_change', op, args)
  const save = (handle: string, listed = true, sharing = 'all') =>
    write('save', { handle, listed, bio: 'hello', tint: 1, sharing })
  const restore = async (batch: object[], apply = true) =>
    (
      await db.query<{ r: any }>('select wp_restore_comments($1::jsonb,$2) r', [
        JSON.stringify(batch),
        apply,
      ])
    ).rows[0].r
  const post = (body: string, parent?: string, season = 1) =>
    write('post', { title, season, episode: 1, body, parent, spoiler: true })
  await as(0)
  await assert.rejects(restore([]), /permission denied/)
  await assert.rejects(write('post', { title }), /permission denied/)
  await assert.rejects(db.query('select * from wp_social.comments'), /permission denied/)
  await as(1)
  await assert.rejects(post('a'), /profile required/)
  await save('First')
  await db.exec(
    "insert into wp_votes(title_id,season,episode,score,is_private) values ('series-tt0903747',1,1,7,false),('series-tt0903747',1,2,9,true)",
  )
  const ratings = async () => (await db.query('select * from wp_scores($1)', [title])).rows
  const baseline = await ratings()
  assert.equal(baseline.length, 1)
  const root = await post('a')
  assert.equal(root.score, 7)
  assert.equal(root.spoiler, true)
  assert.equal(root.avatar, 'initial')
  const changeAvatar = (avatar: string) =>
    write('save', { handle: 'First', listed: true, bio: 'hello', tint: 3, sharing: 'all', avatar })
  for (const name of Object.keys(avatars)) {
    await changeAvatar(name)
    assert.equal((await read('identity')).avatar, name)
  }
  assert.equal(avatarKey('constructor'), 'initial')
  await changeAvatar('orbit')
  await assert.rejects(changeAvatar('https://example.com/avatar.png'), /constraint/)
  assert.equal((await read('profile')).profile.avatar, 'orbit')
  assert.deepEqual(await read('identity'), { avatar: 'orbit', tint: 3, initial: 'F' })
  assert.equal((await read('thread', { title })).avatar, 'orbit')
  await save('First') // Older clients omit the avatar key.
  assert.equal((await read('identity')).avatar, 'orbit')
  await as(0)
  assert.equal(await read('identity', { handle: 'First' }), null)
  assert.equal((await read('recent')).items[0].avatar, 'orbit')
  assert.equal((await read('members')).items[0].avatar, 'orbit')
  await as(2)
  assert.equal(await read('identity'), null)
  await assert.rejects(save('first'), /duplicate key/)
  await save('Second')
  await assert.rejects(write('edit', { id: root.id, body: 'bad' }), /missing/)
  await assert.rejects(write('delete', { id: root.id }), /missing/)
  await assert.rejects(post('wrong season', root.id, 2), /invalid parent/)
  await assert.rejects(post('   '), /constraint/)
  const child = await post('child', root.id)
  const leaf = await post('leaf', child.id)
  assert.equal(leaf.depth, 2)
  assert.equal(leaf.score, null) // No rating required to comment.
  assert.deepEqual(await ratings(), baseline)
  assert.equal((await read('thread', { title, parent: root.id })).items[0].replies, 1)
  assert.equal((await read('thread', { title, season: 2, episode: 1 })).total, 0)
  assert.equal((await read('thread', { title })).items.length, 1)
  assert.equal((await read('thread', { title, focus: child.id })).items[0].body, 'child')
  assert.deepEqual((await write('react', { id: root.id, kind: 'like' })).reactions, { like: 1 })
  assert.deepEqual((await write('react', { id: root.id, kind: 'love' })).reactions, { love: 1 })
  assert.deepEqual((await write('react', { id: root.id })).reactions, {})
  await write('report', { id: root.id })
  await write('report', { id: root.id })
  assert.equal((await read('thread', { title })).items[0].reported, true)
  await as(0)
  const first = await read('profile', { handle: 'FIRST' })
  assert.equal(first.items.length, 1)
  assert.equal(first.profile.votes, 1)
  assert.equal(first.profile.average, 7)
  assert.equal((await read('profile', { handle: 'First', section: 'private' })).items.length, 0)
  const all = await read('members', { q: 'iRs' })
  assert.equal(all.items.length, 1)
  assert(
    !JSON.stringify([first, all, await read('thread', { title }), await read('recent')]).includes(id(1)),
  )
  assert.equal((await read('thread', { title })).items[0].reported, false)
  await as(1)
  await save('First', false)
  await as(0)
  assert.equal((await read('members', { q: 'First' })).items.length, 0)
  assert.equal((await read('profile', { handle: 'First' })).profile, null)
  assert.equal((await read('thread', { title })).items[0].deleted, true)
  await as(1)
  await save('First', true, 'none')
  assert.equal((await read('profile')).items.length, 0)
  assert.equal((await write('edit', { id: root.id, body: 'edited' })).body, 'edited')
  assert.equal((await write('delete', { id: root.id })).replies, 1)
  await assert.rejects(post('reply', root.id), /invalid parent/)
  assert.deepEqual(await ratings(), baseline)
  const review = {
    source: id(6),
    author: id(3),
    handle: 'Third',
    tint: 3,
    title,
    season: 0,
    episode: 0,
    score: 8.5,
    body: 'test',
    hidden: false,
    spoiler: false,
    created: '2025-01-01T10:00:00Z',
    reactions: [{ actor: id(4), kind: 'like' }],
  }
  const batch = [review, { ...review, source: id(7), hidden: true, body: 'secret', reactions: [] }]
  await assert.rejects(restore(batch), /permission denied/)
  await db.exec('reset role; set role service_role')
  await assert.rejects(restore([{ ...review, author: id(9) }]), /unknown account/)
  assert.equal((await restore(batch, false)).pending, 2)
  assert.deepEqual(await restore(batch), { pending: 0, imported: 2, reactions: 1 })
  assert.equal((await restore(batch)).imported, 0)
  await assert.rejects(restore([{ ...review, author: id(1) }]), /conflicting source/)
  await as(3)
  assert.deepEqual(await ratings(), baseline)
  assert.equal((await read('profile')).profile.votes, 0)
  await db.exec("insert into wp_votes(title_id,score) values ('series-tt0903747',8.5)")
  assert.equal((await read('profile')).profile.votes, 1)
  assert.equal((await read('profile', { section: 'private' })).items[0].body, 'secret')
  await as(0)
  const r = await read('profile', { handle: 'Third', section: 'comments' })
  assert.equal(r.items.length, 1)
  assert.equal(r.items[0].reactions.like, 1)
  assert(!JSON.stringify(await read('thread', { title })).includes('secret'))
  await as(3)
  const withRating = await ratings()
  await write('delete', { id: r.items[0].id })
  assert.equal((await read('profile')).profile.votes, 0)
  assert.deepEqual(await ratings(), withRating) // Hiding the profile link does not delete the score.
  await db.exec('reset role; set role service_role')
  assert.equal((await restore(batch)).imported, 0)
  await db.exec('reset role; delete from auth.users')
  assert.equal(
    (await db.query('select * from wp_social.comments where body is not null')).rows.length,
    0,
  )
})

test('Profil et lien de discussion · retour de connexion sans paramètres étrangers', () => {
  const path = memberPath('Cinephile_1')
  assert(isMemberPath(path))
  assert(!isMemberPath('/members/a/../b'))
  assert.equal(returnPathAfterLogin(path + '?token=private'), path)
  assert.equal(returnPathAfterLogin('/profile'), '/profile')
  assert.equal(returnPathAfterLogin('/profile?lang=en&secret=abc#avatar'), '/profile?lang=en#avatar')
  assert.equal(returnPathAfterLogin('/profile#unknown'), '/profile')
  assert.equal(returnPathAfterLogin(path + '#avatar'), path)
  assert.equal(returnPathAfterLogin('/community'), '/community')
  const hash = discussionHash({ season: 2, episode: 5 }, id(1))
  assert.deepEqual(discussionRoute(hash), { season: 2, episode: 5, focus: id(1) })
  assert.equal(discussionRoute('#discussion-0x5'), undefined)
  assert.equal(discussionRoute('#discussion-2x10001'), undefined)
  assert.equal(discussionRoute(hash + 'x'), undefined)
  assert.equal(returnPathAfterLogin('/title/' + title + hash), '/title/' + title + hash)
  assert.equal(returnPathAfterLogin('/title/' + title + '#discussion-1x2-bad'), '/title/' + title)
})

test('Avis historiques · compte exact, épisode vérifié, réactions et confidentialité', () => {
  const source = {
    id: id(7),
    user_id: id(1),
    username: 'FilmFan',
    is_private: false,
    activity_visibility: 'public',
    contains_spoilers: true,
    rating: '8.5',
    comment: 'Un avis',
    created_at: '2025-01-02 16:00:00+00',
    updated_at: '2025-01-02T17:00:00Z',
    media_type: 'tv',
    tmdb_tv_id: 42,
    season_number: 1,
    episode_number: 2,
    movie_id: 0,
    reactions: [{ user_id: id(2), helpful: false }],
  }
  const users = [id(1), id(2)]
  const lookup = catalog(
    [['tv/42', 1, 200, 'tt0903747', [[1, 2, '2025-01-01', 'Le retour', 101]]]],
    [[42, 200, 7, 'tt0903747', [[1, 3, '2025-01-01', 'Le retour', 52]]]],
  )
  const [post] = prepareComments([source], users, lookup)
  assert.equal(post.title, title)
  assert.equal(post.episode, 3)
  assert.equal(post.score, 8.5)
  assert.equal(post.spoiler, true)
  assert.equal(post.handle, 'FilmFan')
  assert.equal(post.hidden, false)
  assert.deepEqual(post.reactions, [{ actor: id(2), kind: 'dislike' }])
  for (const flags of [{ is_private: true }, { activity_visibility: 'silent' }, { is_private: null }]) {
    const [silent] = prepareComments([{ ...source, ...flags }], users, lookup)
    assert.equal(silent.hidden, true)
    assert.match(silent.handle, /^Membre_[a-f0-9]{12}$/)
  }
  assert.throws(() => prepareComments([source], [id(1)], lookup), /Unknown account/)
  assert.throws(() => prepareComments([source], [id(2)], lookup), /Unknown account/)
  assert.throws(() => prepareComments([source, source], users, lookup), /Duplicate review/)
  assert.throws(
    () =>
      prepareComments(
        [{ ...source, reactions: [...source.reactions, ...source.reactions] }],
        users,
        lookup,
      ),
    /Duplicate reaction/,
  )
  const exception = {
    from: 'tv/42/1/2',
    title,
    season: 1,
    episode: 3,
    evidence: 'Same episode in both catalogues',
  }
  assert.throws(() => prepareComments([source], users, lookup, [exception]), /conflicts/)
  const empty = catalog([], [])
  assert.throws(() => prepareComments([source], users, empty), /Unresolved/)
  assert.deepEqual(prepareComments([source], users, empty, [exception]), [post])
})
