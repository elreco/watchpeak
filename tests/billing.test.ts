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
  const poll = '/vote?id=00000000-0000-0000-0000-000000000001'
  assert.equal(returnPathAfterLogin(poll + '&next=https://example.com'), poll)
  assert.equal(returnPathAfterLogin('/vote?id=javascript:void(0)'), '/')
  assert.equal(returnPathAfterLogin('/espace?checkout=success'), '/espace')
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
