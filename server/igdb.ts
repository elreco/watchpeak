import { setTimeout as delay } from 'node:timers/promises'
import { cacheTime, dated, json, liveJson, ProviderError } from './network.ts'

const env = process.env
// Client credentials stay on the server. Share a token request across concurrent titles.
let twitchToken: { value: string; expires: number } | undefined
let renewing: Promise<string> | undefined
async function gameToken() {
  if (!env.IGDB_CLIENT_SECRET || !env.IGDB_CLIENT_ID) return env.IGDB_TOKEN
  if (twitchToken && twitchToken.expires > Date.now()) return twitchToken.value
  return (renewing ??= json(
    'https://id.twitch.tv/oauth2/token',
    {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams({
        client_id: env.IGDB_CLIENT_ID,
        client_secret: env.IGDB_CLIENT_SECRET,
        grant_type: 'client_credentials',
      }),
    },
    3200,
  )
    .then((r) => {
      if (!r.access_token || !(r.expires_in > 0)) throw Error('IGDB indisponible')
      twitchToken = {
        value: String(r.access_token),
        expires: Date.now() + Math.max(0, r.expires_in - 300) * 1000,
      }
      return twitchToken.value
    })
    .finally(() => {
      renewing = undefined
    }))
}

type Game = {
  url: string
  rating?: number
  rating_count?: number
  aggregated_rating?: number
  aggregated_rating_count?: number
}

// One Fly process shares the IGDB application quota. Bound waiters as well as
// requests so an overloaded optional source cannot hold the catalog open.
const starts: number[] = []
let pending = 0
async function request(client: string, token: string, steam: string) {
  if (pending >= 8) return
  pending++
  try {
    const deadline = performance.now() + 2300
    while (starts.length === 4) {
      const now = performance.now()
      const wait = starts[0] + 1050 - now
      if (wait <= 0) {
        starts.shift()
        break
      }
      if (now + wait > deadline) return
      await delay(Math.ceil(wait))
    }
    starts.push(performance.now())
    return await liveJson(
      'https://api.igdb.com/v4/external_games',
      {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Client-ID': client,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'text/plain',
        },
        body:
          'fields uid,external_game_source,game.url,game.rating,game.rating_count,game.aggregated_rating,game.aggregated_rating_count; where external_game_source = 1 & uid = "' +
          steam +
          '"; limit 2;',
      },
      3500,
    )
  } finally {
    pending--
  }
}

export async function igdbGame(steam: string): Promise<Game | undefined> {
  const client = env.IGDB_CLIENT_ID
  if (!client || !/^[1-9]\d{0,9}$/.test(steam)) return
  const token = await gameToken()
  if (!token) return
  let data
  try {
    data = await request(client, token, steam)
  } catch (error) {
    // A grant can be revoked before its expiry. Retry once with a new app token.
    if (!(error instanceof ProviderError) || error.status !== 401 || !env.IGDB_CLIENT_SECRET) throw error
    if (twitchToken?.value === token) twitchToken = undefined
    const next = await gameToken()
    if (!next) return
    data = await request(client, next, steam)
  }
  if (
    !Array.isArray(data) ||
    data.length !== 1 ||
    data[0]?.uid !== steam ||
    data[0].external_game_source !== 1
  )
    return
  const game = data[0].game
  if (
    typeof game?.url !== 'string' ||
    !/^https:\/\/(?:www\.)?igdb\.com\/games\/[a-z0-9-]+\/?$/.test(game.url)
  )
    return
  return dated(game, cacheTime(data))
}
