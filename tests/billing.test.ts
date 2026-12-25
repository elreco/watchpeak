import test from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { checkoutParams, matchPrice, verifyEvent, paymentSettled } from '../server/billing.ts'
import { plans } from '../shared/plans.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'

test('Le serveur fixe le prix, les quantités et les URL de retour', () => {
  const p = checkoutParams('cus', 'price', 'https://watchpeak.example', 'retry')
  assert.equal(p.mode, 'subscription')
  assert.equal(p.automatic_tax?.enabled, true)
  assert.equal(p.ui_mode, 'hosted_page')
  assert.deepEqual(p.line_items, [{ price: 'price', quantity: 1 }])
  assert.equal(Object.hasOwn(p, 'payment_method_types'), false)
  assert.deepEqual(p, checkoutParams('cus', 'price', 'https://watchpeak.example', 'retry'))
  for (const plan of plans) {
    const price = {
      lookup_key: plan.key,
      currency: 'eur',
      unit_amount: plan.amount,
      tax_behavior: 'inclusive',
      billing_scheme: 'per_unit',
      recurring: { interval: plan.interval, usage_type: 'licensed', interval_count: 1 },
    } as Stripe.Price
    assert.equal(matchPrice(price), plan)
    for (const change of [
      { unit_amount: 10 },
      { currency: 'usd' },
      { lookup_key: 'watchpeak_plus_monthly_eur_v1' },
      { tax_behavior: 'unspecified' },
      { recurring: null },
    ])
      assert.equal(matchPrice({ ...price, ...change }), undefined)
  }
})
test('Stripe refuse les événements modifiés, expirés et de la mauvaise instance', () => {
  const client = new Stripe('local')
  const secret = 'test_only'
  const payload = JSON.stringify({ id: 'evt', livemode: false, data: { object: {} } })
  const signature = client.webhooks.generateTestHeaderString({ payload, secret })
  assert.equal(verifyEvent(client, Buffer.from(payload), signature, secret, false).id, 'evt')
  assert.throws(() => verifyEvent(client, Buffer.from(payload + ' '), signature, secret, false))
  assert.throws(() => verifyEvent(client, Buffer.from(payload), signature, secret, true))
  const old = client.webhooks.generateTestHeaderString({ payload, secret, timestamp: 1000 })
  assert.throws(() => verifyEvent(client, Buffer.from(payload), old, secret, false))
})
test('Le retour de connexion conserve uniquement un identifiant de vote valide', () => {
  const poll = '/poll?id=00000000-0000-0000-0000-000000000001'
  assert.equal(returnPathAfterLogin(poll + '&next=https://example.com'), poll)
  assert.equal(returnPathAfterLogin('/poll?id=javascript:void(0)'), '/')
  assert.equal(returnPathAfterLogin('/workspace?checkout=success'), '/workspace')
})

test('Une facture mal réglée, remboursée ou contestée ne débloque pas les droits', async () => {
  const invoice = { status: 'paid', amount_paid: 399, id: 'in_demo' } as const
  const charge = { paid: true, captured: true, refunded: false, disputed: false }
  let status = 'needs_response'
  let hasMore = false
  const fake = {
    invoicePayments: {
      list: async () => ({ data: [{ payment: { payment_intent: 'pi_demo' } }], has_more: hasMore }),
    },
    paymentIntents: { retrieve: async () => ({ latest_charge: 'ch_demo' }) },
    charges: { retrieve: async () => charge },
    disputes: { list: async () => ({ data: [{ status }], has_more: false }) },
  } as unknown as Stripe
  assert.equal(await paymentSettled(fake, invoice), true)
  assert.equal(await paymentSettled(fake, { ...invoice, status: 'open' }), false)
  assert.equal(await paymentSettled(fake, { ...invoice, amount_paid: 0 }), false)
  charge.captured = false
  assert.equal(await paymentSettled(fake, invoice), false)
  charge.captured = true
  charge.refunded = true
  assert.equal(await paymentSettled(fake, invoice), false)
  charge.refunded = false
  charge.disputed = true
  assert.equal(await paymentSettled(fake, invoice), false)
  status = 'lost'
  assert.equal(await paymentSettled(fake, invoice), false)
  status = 'won'
  assert.equal(await paymentSettled(fake, invoice), true)
  hasMore = true
  assert.equal(await paymentSettled(fake, invoice), false)
})

test('Les quatre prix sont contrôlés par environnement, périodicité et catégorie avant paiement', async () => {
  const { checkedPrice } = await import('../server/billing.ts')
  for (const plan of plans) {
    const price = {
      id: 'price_example',
      active: true,
      livemode: false,
      lookup_key: plan.key,
      unit_amount: plan.amount,
      currency: 'eur',
      tax_behavior: 'inclusive',
      billing_scheme: 'per_unit',
      recurring: { interval: plan.interval, usage_type: 'licensed', interval_count: 1 },
      product: { active: true, tax_code: plan.tier === 'plus' ? 'txcd_10103000' : 'txcd_10103001' },
    } as Stripe.Price
    assert.equal(checkedPrice([price], plan, false), price.id)
    assert.throws(() => checkedPrice([price], plan, true))
    assert.throws(() => checkedPrice([], plan, false))
    assert.throws(() => checkedPrice([price, price], plan, false))
    assert.throws(() => checkedPrice([{ ...price, active: false }], plan, false))
    assert.throws(() =>
      checkedPrice(
        [{ ...price, product: { active: true, tax_code: null } as Stripe.Product }],
        plan,
        false,
      ),
    )
    const params = checkoutParams('cus', price.id, 'https://watchpeak.example', 'session', plan)
    assert.match(params.integration_identifier!, /^watchpeak_web_[a-z]{8}$/)
    assert.equal(params.metadata?.offer, plan.key)
    assert.equal(
      params.success_url,
      'https://watchpeak.example/workspace?checkout=success' + (plan.tier === 'studio' ? '#studio' : ''),
    )
    assert.equal(new URL(params.cancel_url!).pathname, '/pricing')
    assert.equal(params.cancel_url?.includes('cycle=year'), plan.interval === 'year')
  }
})

test('Un abandon reprend la même session, le changement de formule nécessite une confirmation liée à la session', async () => {
  const { checkoutForCustomer } = await import('../server/billing.ts')
  const first = plans[0]
  const previous = {
    id: 'price_month',
    lookup_key: first.key,
    currency: 'eur',
    unit_amount: first.amount,
    tax_behavior: 'inclusive',
    billing_scheme: 'per_unit',
    recurring: { interval: 'month', usage_type: 'licensed', interval_count: 1 },
  }
  const prior = {
    id: 'cs_previous',
    mode: 'subscription',
    metadata: { service: 'watchpeak' },
    status: 'open',
    url: 'https://checkout.stripe.com/before',
  }
  let active = false,
    expired = 0,
    created = 0
  const client = {
    subscriptions: { list: () => (active ? [{ status: 'active' }] : []) },
    checkout: {
      sessions: {
        list: async () => ({ data: [prior] }),
        listLineItems: async () => ({ data: [{ price: previous, quantity: 1 }] }),
        expire: async (id: string) => {
          assert.equal(id, prior.id)
          expired++
        },
        create: async (options: Stripe.Checkout.SessionCreateParams, request: Stripe.RequestOptions) => {
          created++
          assert.equal(options.line_items?.[0]?.price, 'price_annual')
          assert.equal(request.idempotencyKey, 'wp-checkout-cus-cs_previous')
          return { url: 'https://checkout.stripe.com/after' }
        },
      },
    },
  } as unknown as Stripe
  const checkout = (annual: boolean, confirm?: string) =>
    checkoutForCustomer(
      client,
      'cus',
      annual ? plans[1] : first,
      annual ? 'price_annual' : 'price_month',
      'https://watchpeak.example',
      confirm,
    )
  assert.equal((await checkout(false)).body.url, prior.url)
  const conflict = await checkout(true)
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.offer, first.key)
  assert.ok(conflict.body.replace)
  assert.equal((await checkout(true, 'unrelated')).status, 409)
  assert.equal(expired + created, 0)
  assert.equal(
    (await checkout(true, conflict.body.replace)).body.url,
    'https://checkout.stripe.com/after',
  )
  assert.equal(expired, 1)
  assert.equal(created, 1)
  active = true
  assert.equal((await checkout(true, conflict.body.replace)).status, 409)
  assert.equal(expired + created, 2)
})

test('Seuls les points d’entrée reconnus accompagnent le choix du forfait', () => {
  const params = (v: string) =>
    checkoutParams('cus', 'price', 'https://test.example', 'attempt', plans[3], v)
  assert.equal(params('console').metadata?.entry, 'console')
  assert.equal(params('https://untrusted.invalid/?x').subscription_data?.metadata?.entry, 'pricing')
  assert.equal(
    returnPathAfterLogin('/pricing?plan=studio&from=console#studio'),
    '/pricing?plan=studio&from=console#studio',
  )
  assert.equal(
    returnPathAfterLogin('/pricing?plan=creator&from=unknown#creator'),
    '/pricing?plan=creator#creator',
  )
})
