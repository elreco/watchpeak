import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseWidget, whereToWatch } from '../server/whereToWatch.ts'

const key = 'private-test-widget'
function offer(price: number, type = 'rent', objectType = 'movie', country = 'fr', provider = 'Cinema') {
  const data = [
    {
      schema: 'iglu:com.justwatch/clickout_context/jsonschema/1-3-2',
      data: { provider, providerId: 8, partnerId: 15, monetizationType: type, price, currency: 'EUR' },
    },
    {
      schema: 'iglu:com.justwatch/title_context/jsonschema/1-3-0',
      data: { objectType, jwEntityId: objectType === 'movie' ? 'tm42' : 'ts12' },
    },
  ]
  const cx = Buffer.from(JSON.stringify({ data })).toString('base64')
  const url =
    'https://click.justwatch.com/a?cx=' +
    encodeURIComponent(cx) +
    '&r=https%3A%2F%2Fexample.org%2F%3Fref%3Dunique&uct_country=' +
    country
  return {
    url,
    html:
      '<div class="jw-offer"><a href="' +
      url.replaceAll('&', '&amp;') +
      '"><img src="https://images.justwatch.com/icon/42/logo.png"></a></div>',
  }
}
test('JustWatch garde le lien partenaire complet et distingue la location de l’achat', () => {
  const rent = offer(2.99)
  const html = [offer(4.99), rent, offer(8, 'buy'), offer(0, 'unsupported')].map((e) => e.html).join('')
  const result = parseWidget(html, 'movie', key)
  assert.equal(result.entity, 'tm42')
  assert.deepEqual(
    result.offers.map((o) => [o.type, o.price]),
    [
      ['rent', 2.99],
      ['buy', 8],
    ],
  )
  assert.equal(result.offers[0].href, rent.url)
  assert.equal(parseWidget(offer(500, 'buy', 'show').html, 'show', key).offers[0].price, undefined)
})
test('Refus des mauvais pays, types et domaines, des offres illisibles et des identifiants privés', () => {
  const body = offer(2).html
  for (const html of [
    offer(1, 'buy', 'movie', 'us').html,
    offer(1, 'buy', 'show').html,
    body.replace('click.justwatch.com', 'click.justwatch.com.example.org'),
    body.replace('cx=', 'cx=!!!&amp;unused='),
    body.replace('?cx=', '?api_key=' + key + '&amp;cx='),
    offer(1, 'buy', 'movie', 'fr', key).html,
  ])
    assert.equal(parseWidget(html, 'movie', key).offers.length, 0)
})
test('Le widget utilise la configuration serveur, partage ses requêtes et borne la fiche au pays du partenaire', async (t) => {
  const before = process.env
  t.after(() => {
    process.env = before
  })
  process.env = {
    ...before,
    JUSTWATCH_WEBPAGE: 'https://example.org',
    JUSTWATCH_WIDGET_KEY: key,
    JUSTWATCH_IFRAME_KEY: 'test',
  }
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (address: string, options: RequestInit) => {
    requests++
    const url = new URL(address)
    assert.equal(options.redirect, 'error')
    if (url.hostname === 'widget.justwatch.com') {
      assert.equal(url.searchParams.get('id'), 'tt0816692')
      assert.equal(url.searchParams.get('api_key'), key)
      assert.equal(url.searchParams.get('country'), 'fr')
      assert.equal(url.searchParams.get('webpage'), 'https://example.org')
      return new Response(offer(3).html, { headers: { 'Content-Type': 'text/html' } })
    }
    assert.equal(url.hostname, 'apis.justwatch.com')
    assert.ok(!String(options.body).includes(key))
    return Response.json({
      data: { node: { id: 'tm42', content: { fullPath: '/fr/film/interstellar' } } },
    })
  })
  assert.equal(await whereToWatch('game-42'), undefined)
  const results = await Promise.all([whereToWatch('movie-tt0816692'), whereToWatch('movie-tt0816692')])
  assert.equal(requests, 2)
  assert.equal(results[0]?.link, 'https://www.justwatch.com/fr/film/interstellar')
  assert.equal(results[0]?.offers.length, 1)
  assert.ok(!JSON.stringify(results).includes(key))
})
