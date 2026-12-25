import test from 'node:test'
import assert from 'node:assert/strict'
import { redirectPath, redirectAnchor } from '../shared/redirects.ts'
import { indexPaths, otherPaths, titlePath, titleIdFromPath, pageKind } from '../shared/pages.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { isSocialPath } from '../shared/social.ts'
import { localURL, locales } from '../shared/locale.ts'
import { picks } from '../shared/picks.ts'

test('Les liens français rejoignent la page anglaise directement, slash final compris', () => {
  const changes = [
    ['/methode', '/methodology'],
    ['/offres', '/pricing'],
    ['/comparer', '/compare'],
    ['/espace', '/workspace'],
    ['/liste', '/watchlist'],
    ['/vote', '/poll'],
    ['/communaute', '/community'],
    ['/mon-profil', '/profile'],
    ['/membre/Test_42', '/members/Test_42'],
    ['/membre/offres', '/members/offres'],
    ['/explorer', '/explore/series'],
    ['/classements', '/rankings/series'],
    ...picks.map((t) => ['/titre/' + t.id, '/title/' + t.id]),
  ]
  for (const [old, kind, slug] of [
    ['series', 'series', 'series'],
    ['films', 'movie', 'movies'],
    ['jeux', 'game', 'games'],
    ['animes', 'anime', 'anime'],
  ]) {
    for (const [from, to] of [
      ['/explorer/', '/explore/'],
      ['/classements/', '/rankings/'],
    ]) {
      changes.push([from + old, to + slug])
      assert.equal(pageKind(to + slug), kind)
    }
  }
  for (const [old, current] of changes) {
    assert.equal(redirectPath(old), current, old)
    assert.equal(redirectPath(old + '/'), current, old)
    assert.equal(redirectPath(current), undefined, current)
    assert.equal(redirectPath(current + '/'), current, current)
    assert(
      indexPaths.includes(current) || otherPaths.includes(current) || isSocialPath(current),
      current,
    )
  }
  for (const t of picks) {
    assert.equal(titleIdFromPath(titlePath(t)), t.id)
    for (const lang of locales)
      assert.equal(localURL(titlePath(t), lang).split('?')[0], '/title/' + t.id)
  }
})

test('Un lien déjà partagé conserve les filtres et la discussion après authentification', () => {
  const discussion = '#discussion-4x5-00000000-0000-4000-8000-000000000001'
  assert.equal(
    returnPathAfterLogin(
      '/titre/series-tt0903747?season=4&source=Watch+Peak&lang=de&code=test' + discussion,
    ),
    '/title/series-tt0903747?season=4&source=Watch+Peak&lang=de' + discussion,
  )
  assert.equal(returnPathAfterLogin('/espace?checkout=success#studio'), '/workspace#studio')
  assert.equal(
    returnPathAfterLogin('/offres?plan=plus&cycle=year&lang=it#plus'),
    '/pricing?plan=plus&cycle=year&lang=it#plus',
  )
  assert.equal(returnPathAfterLogin('/membre/A_B?lang=es'), '/members/A_B?lang=es')
  assert.equal(
    returnPathAfterLogin('/vote?id=00000000-0000-0000-0000-000000000001'),
    '/poll?id=00000000-0000-0000-0000-000000000001',
  )
  assert.equal(redirectAnchor('/pricing', '#comparatif'), '#comparison')
  assert.equal(redirectAnchor('/', '#tendances'), '#trending')
  assert.equal(redirectAnchor('/', '#bilan-plus'), '#plus-overview')
  assert.equal(redirectAnchor('/auth/callback', '#comparatif'), undefined)
})

test('Les redirections ne réécrivent ni les API, ni les noms de membre, ni les chemins invalides', () => {
  for (const path of [
    '//example.org/',
    '/offres//',
    '/membre/a/b',
    '/membre/%2F',
    '/titre/invalid',
    '/members/liste',
    '/auth/callback',
    '/v1/titles',
    '/ui/title/series-tt0903747',
    '/api/billing/status',
    '/mcp',
    '/classements/inconnu',
    '/offres-extra',
  ]) {
    assert.equal(redirectPath(path), undefined, path)
  }
})
