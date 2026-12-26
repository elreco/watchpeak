import { createHash } from 'node:crypto'
import express, { type Request, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { placement, plans, type Plan } from '../shared/plans.ts'
import { validId } from '../shared/model.ts'

const {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  STRIPE_RESTRICTED_KEY,
  STRIPE_WEBHOOK_SECRET,
  STRIPE_PORTAL_CONFIGURATION,
  PUBLIC_URL,
  WATCHPEAK_CHECKOUT,
} = process.env
const db =
  !process.argv.includes('--imdb-personal') && SUPABASE_URL && SUPABASE_SECRET_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null
const stripe = STRIPE_RESTRICTED_KEY
  ? new Stripe(STRIPE_RESTRICTED_KEY, { timeout: 8000, maxNetworkRetries: 1 })
  : null
const origin = PUBLIC_URL ? new URL(PUBLIC_URL).origin : undefined
const live = STRIPE_RESTRICTED_KEY?.startsWith('rk_live_')
const keyModeValid = live || STRIPE_RESTRICTED_KEY?.startsWith('rk_test_')
const portalReady = !!(
  keyModeValid &&
  stripe &&
  db &&
  origin &&
  STRIPE_PORTAL_CONFIGURATION &&
  (!live || origin.startsWith('https://'))
)
const checkoutReady =
  portalReady && STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') === true && WATCHPEAK_CHECKOUT === 'true'
const hash = (v: string) => createHash('sha256').update(v).digest('hex')
const idOf = (v: { id: string } | string | null | undefined) => (typeof v === 'string' ? v : v?.id)

export function matchPrice(
  p: Pick<
    Stripe.Price,
    'lookup_key' | 'unit_amount' | 'currency' | 'recurring' | 'tax_behavior' | 'billing_scheme'
  >,
) {
  return plans.find(
    (plan) =>
      plan.key === p.lookup_key &&
      p.currency === 'eur' &&
      p.unit_amount === plan.amount &&
      p.tax_behavior === 'inclusive' &&
      p.billing_scheme === 'per_unit' &&
      p.recurring?.interval === plan.interval &&
      p.recurring.interval_count === 1 &&
      p.recurring.usage_type === 'licensed',
  )
}
export function checkoutParams(
  customer: string,
  price: string,
  origin: string,
  attempt: string,
  plan?: Plan,
  from?: unknown,
): Stripe.Checkout.SessionCreateParams {
  const metadata = { service: 'watchpeak', entry: placement(from), ...(plan ? { offer: plan.key } : {}) }
  return {
    metadata,
    subscription_data: { metadata },
    customer,
    mode: 'subscription',
    ui_mode: 'hosted_page',
    origin_context: 'web',
    integration_identifier:
      'watchpeak_web_' +
      Array.from(createHash('sha256').update(attempt).digest().subarray(0, 8), (n) =>
        String.fromCharCode(97 + (n % 26)),
      ).join(''),
    line_items: [{ price, quantity: 1 }],
    automatic_tax: { enabled: true },
    billing_address_collection: 'required',
    customer_update: { address: 'auto', name: 'auto' },
    tax_id_collection: { enabled: true },
    success_url: origin + '/workspace?checkout=success' + (plan?.tier === 'studio' ? '#studio' : ''),
    cancel_url:
      origin +
      '/pricing' +
      (plan
        ? '?plan=' + plan.tier + (plan.interval === 'year' ? '&cycle=year' : '') + '#' + plan.tier
        : ''),
  }
}
export function checkedPrice(rows: Stripe.Price[], plan: Plan, live: boolean) {
  const active = rows.filter((p) => p.active && p.lookup_key === plan.key)
  const p = active[0]
  if (
    active.length !== 1 ||
    p.livemode !== live ||
    matchPrice(p) !== plan ||
    typeof p.product === 'string' ||
    p.product.deleted ||
    !p.product.active ||
    idOf(p.product.tax_code) !== (plan.tier === 'plus' ? 'txcd_10103000' : 'txcd_10103001')
  )
    throw Error('Catalogue unavailable')
  return p.id
}
async function prices(selected: readonly Plan[]) {
  return (
    await stripe!.prices.list({
      lookup_keys: selected.map((p) => p.key),
      active: true,
      limit: 10,
      expand: ['data.product'],
    })
  ).data
}
// Shared, short-lived availability check. Resolving a purchased price always bypasses the cache.
let catalogue: { until: number; ready: Promise<boolean> } | undefined
function canSell() {
  if (!checkoutReady) return false
  if (catalogue && catalogue.until > Date.now()) return catalogue.ready
  const ready = prices(plans)
    .then((rows) => plans.every((p) => !!checkedPrice(rows, p, !!live)))
    .catch(() => false)
  catalogue = { until: Date.now() + 60000, ready }
  return ready
}

const billing = express.Router()
billing.use((_req, res, next) => {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' })
  next()
})
export function verifyEvent(
  client: Stripe,
  body: Buffer,
  signature: string,
  secret: string,
  live: boolean,
) {
  const event = client.webhooks.constructEvent(body, signature, secret)
  if (event.livemode !== live || event.account) throw Error('Invalid event context')
  return event
}
// Do not trust a cached Checkout success redirect or an out-of-order event snapshot.
export async function paymentSettled(
  client: Stripe,
  invoice: Pick<Stripe.Invoice, 'status' | 'amount_paid' | 'id'>,
) {
  if (invoice.status !== 'paid' || invoice.amount_paid <= 0 || !invoice.id) return false
  const payments = await client.invoicePayments.list({ invoice: invoice.id, status: 'paid', limit: 10 })
  if (!payments.data.length || payments.has_more) return false
  for (const { payment } of payments.data) {
    let chargeId = idOf(payment.charge)
    const intent = idOf(payment.payment_intent)
    if (intent) chargeId = idOf((await client.paymentIntents.retrieve(intent)).latest_charge)
    if (!chargeId) return false
    const charge = await client.charges.retrieve(chargeId)
    if (!charge.paid || !charge.captured || charge.refunded) return false
    if (charge.disputed) {
      const disputes = await client.disputes.list({ charge: chargeId, limit: 10 })
      if (
        !disputes.data.length ||
        disputes.has_more ||
        disputes.data.some((d) => !['won', 'warning_closed'].includes(d.status))
      )
        return false
    }
  }
  return true
}
async function syncSubscription(event: string, sub: string, customer: string) {
  const key = event + '_' + sub
  const { data: previous } = await db!
    .from('wp_subscriptions')
    .select('plan, revision')
    .eq('subscription_id', sub)
    .maybeSingle()
    .throwOnError()
  const current = await stripe!.subscriptions.retrieve(sub, { expand: ['latest_invoice'] })
  if (idOf(current.customer) !== customer) throw Error('Unmatched customer')
  const item = current.items.data[0]
  const plan =
    item && current.items.data.length === 1 && item.quantity === 1 ? matchPrice(item.price) : undefined
  if (!plan && !previous) return
  let state: string = current.status
  if (!plan || current.pause_collection) state = 'suspended'
  else if (state === 'active') {
    const invoice = current.latest_invoice
    if (!invoice || typeof invoice === 'string' || !(await paymentSettled(stripe!, invoice)))
      state = 'unpaid'
  }
  const { data } = await db!
    .rpc('wp_sync_subscription', {
      event_key: key,
      sub,
      customer,
      tier: plan?.tier ?? previous!.plan,
      state,
      paid_to: new Date((item?.current_period_end ?? 0) * 1000).toISOString(),
      ending: !!(current.cancel_at_period_end || current.cancel_at),
      expected: previous?.revision ?? 0,
    })
    .throwOnError()
  if (!data) throw Error('Concurrent event, retry')
}
async function reconcile(event: Stripe.Event) {
  const obj = event.data.object as {
    id: string
    customer?: string
    subscription?: string
    charge?: string
  }
  if (
    event.type !== 'radar.early_fraud_warning.created' &&
    !/^(customer\.subscription\.|invoice\.|checkout\.session\.|charge\.(refunded|dispute\.))/.test(
      event.type,
    )
  )
    return
  if (
    event.type.startsWith('checkout.session.') &&
    (obj as { payment_status?: string }).payment_status !== 'paid'
  )
    return
  let customer = obj.customer
  if (!customer && obj.charge) customer = idOf((await stripe!.charges.retrieve(obj.charge)).customer)
  if (!customer) return
  const { data } = await db!
    .from('wp_customers')
    .select('customer_id')
    .eq('customer_id', customer)
    .maybeSingle()
    .throwOnError()
  if (!data) return
  if (event.type === 'radar.early_fraud_warning.created')
    console.warn('Stripe · alerte de fraude à examiner dans le tableau de bord', event.id)
  const sub = event.type.startsWith('customer.subscription.') ? obj.id : obj.subscription
  if (sub) return syncSubscription(event.id, sub, customer)
  // Works for both legacy invoice.subscription and newer invoice.parent payloads.
  for await (const sub of stripe!.subscriptions.list({ customer, status: 'all', limit: 50 })) {
    if (!['canceled', 'incomplete_expired'].includes(sub.status))
      await syncSubscription(event.id, sub.id, customer)
  }
}
billing.post('/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  if (!stripe || !db || !STRIPE_WEBHOOK_SECRET) return res.sendStatus(503)
  let event
  try {
    event = verifyEvent(
      stripe,
      req.body,
      req.get('stripe-signature') ?? '',
      STRIPE_WEBHOOK_SECRET,
      !!STRIPE_RESTRICTED_KEY?.includes('_live_'),
    )
  } catch {
    return res.sendStatus(400)
  }
  await reconcile(event)
  res.sendStatus(200)
})
billing.use(
  rateLimit({ limit: 30, windowMs: 60000, legacyHeaders: false }),
  express.json({ limit: '2kb' }),
)
billing.get('/status', async (_req, res) => res.json({ checkout: await canSell(), portal: portalReady }))
billing.post(['/checkout', '/portal'], async (req, res) => {
  const portal = req.path === '/portal'
  if (!stripe || !db || !origin || !(portal ? portalReady : checkoutReady)) return res.sendStatus(503)
  if (req.get('Origin') !== origin || !req.is('application/json')) return res.sendStatus(403)
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
  if (!token) return res.sendStatus(401)
  const {
    data: { user },
    error,
  } = await db.auth.getUser(token)
  if (error || !user?.email_confirmed_at || !user.email) return res.sendStatus(401)
  const { data: row } = await db
    .from('wp_customers')
    .select('customer_id')
    .eq('user_id', user.id)
    .maybeSingle()
    .throwOnError()
  let customer: string | undefined = row?.customer_id
  if (portal) {
    if (!customer) return res.sendStatus(404)
    const session = await stripe.billingPortal.sessions.create({
      customer,
      configuration: STRIPE_PORTAL_CONFIGURATION,
      return_url: origin + '/workspace',
    })
    return res.json({ url: session.url })
  }
  const plan = plans.find((x) => x.key === req.body?.plan)
  if (!plan) return res.sendStatus(400)
  const price = checkedPrice(await prices([plan]), plan, !!live)
  if (!customer) {
    customer = (
      await stripe.customers.create({ email: user.email }, { idempotencyKey: 'wp-customer-' + user.id })
    ).id
    await db.from('wp_customers').insert({ customer_id: customer, user_id: user.id }).throwOnError()
  }
  const response = await checkoutForCustomer(
    stripe,
    customer,
    plan,
    price,
    origin,
    req.body?.replace,
    req.body?.from,
  )
  res.status(response.status).json(response.body)
})
export async function checkoutForCustomer(
  stripe: Stripe,
  customer: string,
  plan: Plan,
  price: string,
  origin: string,
  confirmed?: string,
  from?: unknown,
) {
  // The customer is created exclusively for this account, never matched by email.
  const prior = (await stripe.checkout.sessions.list({ customer, limit: 1 })).data[0]
  for await (const sub of stripe.subscriptions.list({ customer, status: 'all', limit: 100 })) {
    if (!['canceled', 'incomplete_expired'].includes(sub.status))
      return { status: 409 as const, body: { error: 'subscription_conflict' } }
  }
  if (prior?.status === 'open') {
    const lines = await stripe.checkout.sessions.listLineItems(prior.id, { limit: 2 })
    const previous = lines.data[0]?.price
    if (
      prior.mode !== 'subscription' ||
      prior.metadata?.service !== 'watchpeak' ||
      lines.data.length !== 1 ||
      lines.data[0].quantity !== 1 ||
      !previous ||
      !matchPrice(previous) ||
      !prior.url
    )
      return { status: 409 as const, body: { error: 'subscription_conflict' } }
    if (previous.id === price) return { status: 200 as const, body: { url: prior.url } }
    // Never expire a different tab's session without an explicit confirmation for that exact session.
    const replace = hash(prior.id)
    if (confirmed !== replace)
      return {
        status: 409 as const,
        body: { error: 'open_checkout', offer: previous.lookup_key, replace },
      }
    await stripe.checkout.sessions.expire(prior.id)
  }
  // Concurrent choices compete for a single idempotency key until the previous session changes.
  const attempt = 'wp-checkout-' + customer + '-' + (prior?.id ?? 'first')
  const session = await stripe.checkout.sessions.create(
    checkoutParams(customer, price, origin, attempt, plan, from),
    { idempotencyKey: attempt },
  )
  return { status: 200 as const, body: { url: session.url } }
}
billing.use((_req, res) => res.sendStatus(404))
export { billing, db as serviceDb }

export async function consume(req: Request) {
  const key = req.get('authorization')?.match(/^Bearer (wp_[a-f0-9]{64})$/)?.[1]
  if (!key) return { status: 401 }
  if (!db) return { status: 503 }
  const { data: remaining } = await db.rpc('wp_consume', { digest: hash(key) }).throwOnError()
  if (!Number.isInteger(remaining)) return { status: 403 }
  if (remaining < 0) return { status: 429 }
  return { status: 200, remaining: Number(remaining) }
}
export async function history(req: Request, id: string) {
  if (!validId.test(id)) return { status: 400 }
  const access = await consume(req)
  if (access.remaining === undefined) return access
  const { data } = await db!
    .from('wp_daily')
    .select('day,score,votes')
    .eq('title_id', id)
    .order('day', { ascending: false })
    .limit(365)
    .throwOnError()
  return {
    status: 200,
    id,
    scale: 10,
    source: 'Watch Peak',
    remaining: access.remaining,
    observations: data,
  }
}
