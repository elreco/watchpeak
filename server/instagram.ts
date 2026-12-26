import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { metrics, type Metrics } from '../shared/reels.ts'

const key = Buffer.from(process.env.REELS_ENCRYPTION_KEY || '', 'base64')
const client = process.env.INSTAGRAM_APP_ID
const secret = process.env.INSTAGRAM_APP_SECRET
export const origin = new URL(process.env.PUBLIC_URL || 'http://localhost:8080').origin
const callback = origin + '/api/reels/callback'
const version = process.env.INSTAGRAM_API_VERSION || 'v27.0'
const graph = 'https://graph.instagram.com/'
export const configured = !!(
  client &&
  secret &&
  key.length === 32 &&
  /^v\d+\.\d+$/.test(version) &&
  origin.startsWith('https://')
)
const scopes = [
  'instagram_business_basic',
  'instagram_business_content_publish',
  'instagram_business_manage_insights',
]

export function seal(value: string, context: string, material = key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', material, iv)
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString(
    'base64url',
  )
}
export function unseal(value: string, context: string, material = key) {
  const data = Buffer.from(value, 'base64url')
  const cipher = createDecipheriv('aes-256-gcm', material, data.subarray(0, 12))
  cipher.setAAD(Buffer.from(context))
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('utf8')
}
export function loginUrl(state: string) {
  return (
    'https://www.instagram.com/oauth/authorize?' +
    new URLSearchParams({
      client_id: client!,
      redirect_uri: callback,
      response_type: 'code',
      scope: scopes.join(','),
      state,
      enable_fb_login: '0',
      force_authentication: '1',
    })
  )
}

export class IgError extends Error {}
async function request(url: string, token?: string, body?: FormData | URLSearchParams) {
  // Never log upstream errors, bodies, or request URLs containing credentials.
  const response = await fetch(url, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    method: body ? 'POST' : 'GET',
    body,
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  }).catch(() => {
    throw new IgError('network')
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data || data.error)
    throw new IgError(
      data?.error?.code === 190 ? 'expired' : response.status === 429 ? 'limit' : 'instagram',
    )
  return data
}
function igId(v: unknown) {
  if (typeof v !== 'string' || !/^\d{1,32}$/.test(v)) throw new IgError('instagram')
  return v
}
const endpoint = (id: string) => graph + version + '/' + igId(id)
function tokenFields(data: { access_token: string; expires_in: number }, owner: string, ig: string) {
  if (!data.access_token || !(data.expires_in > 3600)) throw new IgError('expired')
  const now = Date.now(),
    ttl = data.expires_in * 1000
  return {
    sealed_token: seal(data.access_token, owner + ':' + ig),
    expires_at: new Date(now + ttl).toISOString(),
    refresh_at: new Date(now + Math.max(86400000, ttl - 10 * 86400000)).toISOString(),
  }
}
export async function connect(code: string, owner: string) {
  const form = new FormData()
  for (const [k, v] of Object.entries({
    client_id: client!,
    client_secret: secret!,
    grant_type: 'authorization_code',
    redirect_uri: callback,
    code,
  }))
    form.set(k, v)
  const short = await request('https://api.instagram.com/oauth/access_token', undefined, form)
  const grant = short.data?.[0] ?? short
  if (!grant.access_token) throw new IgError('expired')
  const permissions = String(grant.permissions || '').split(/[, ]+/)
  if (grant.permissions && !scopes.slice(0, 2).every((s) => permissions.includes(s)))
    throw new IgError('permissions')
  const long = await request(
    graph +
      'access_token?' +
      new URLSearchParams({
        grant_type: 'ig_exchange_token',
        client_secret: secret!,
        access_token: grant.access_token,
      }),
  )
  const profile = await request(graph + version + '/me?fields=user_id,username', long.access_token)
  const id = igId(typeof profile.user_id === 'string' ? profile.user_id : profile.id)
  if (!profile.username) throw new IgError('instagram')
  return {
    owner,
    instagram_id: id,
    username: String(profile.username),
    insights: !grant.permissions || permissions.includes(scopes[2]),
    ...tokenFields(long, owner, id),
  }
}
export type IgAccount = {
  owner: string
  instagram_id: string
  username: string
  sealed_token: string
  expires_at: string
  insights: boolean
}
export function access(a: IgAccount) {
  if (Date.parse(a.expires_at) <= Date.now()) throw new IgError('expired')
  return unseal(a.sealed_token, a.owner + ':' + a.instagram_id)
}
export async function refresh(a: IgAccount) {
  const data = await request(
    graph +
      'refresh_access_token?' +
      new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: access(a) }),
  )
  return tokenFields(data, a.owner, a.instagram_id)
}

export async function publish(
  account: IgAccount,
  videoUrl: string,
  caption: string,
  feed: boolean,
  authorize: () => Promise<boolean>,
  { pause = () => delay(60000), audioName }: { pause?: () => Promise<void>; audioName?: string } = {},
) {
  const token = access(account)
  const user = endpoint(account.instagram_id)
  const container = await request(
    user + '/media',
    token,
    new URLSearchParams({
      media_type: 'REELS',
      ...(audioName ? { audio_name: audioName } : {}),
      video_url: videoUrl,
      caption,
      share_to_feed: String(feed),
      thumb_offset: '2200',
    }),
  )
  const id = igId(container.id)
  for (let i = 0; i < 5; i++) {
    if (i) await pause()
    const state = await request(endpoint(id) + '?fields=status_code', token)
    if (state.status_code === 'FINISHED') {
      if (!(await authorize())) throw new IgError('cancelled')
      // There is no retry after this boundary, even if the response is lost.
      try {
        const media = await request(
          user + '/media_publish',
          token,
          new URLSearchParams({ creation_id: id }),
        )
        return igId(media.id)
      } catch {
        throw new IgError('uncertain')
      }
    }
    if (state.status_code !== 'IN_PROGRESS') throw new IgError('processing')
  }
  throw new IgError('processing')
}
export async function permalink(a: IgAccount, id: string) {
  const result = await request(endpoint(id) + '?fields=permalink', access(a))
  return /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reels?)\/[\w-]+\/?$/.test(result.permalink)
    ? String(result.permalink)
    : null
}
export async function insights(a: IgAccount, id: string) {
  const token = access(a)
  const url = endpoint(id) + '/insights?metric='
  const result: Metrics = {}
  async function collect(names: readonly string[]) {
    const data = await request(url + names.join(','), token)
    for (const entry of data.data ?? []) {
      const value = entry.values?.[0]?.value ?? entry.total_value?.value
      if (metrics.includes(entry.name) && Number.isSafeInteger(value) && value >= 0)
        result[entry.name as keyof Metrics] = value
    }
  }
  try {
    await collect(metrics)
  } catch (error) {
    if (!(error instanceof IgError) || error.message !== 'instagram') throw error
    await collect(['views', 'reach'])
  }
  if (!Object.keys(result).length) throw new IgError('insights')
  return result
}
