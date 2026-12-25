import type { SupabaseClient } from '@supabase/supabase-js'
import type { Community } from './model.ts'

// A single request for the whole title. Older self-hosted schemas still work.
let legacy = false
export async function readScores(db: SupabaseClient, media: string, signal: AbortSignal) {
  const request = (rpc: string) => db.rpc(rpc, { media }).abortSignal(signal)
  const useLegacy = legacy
  let result = await request(useLegacy ? 'wp_scores' : 'wp_score_details')
  if (!useLegacy && result.error?.code === 'PGRST202') {
    legacy = true
    result = await request('wp_scores')
  }
  if (result.error || !Array.isArray(result.data)) throw Error('Votes indisponibles')
  return (result.data as Community[]).map(({ distribution, ...row }) =>
    !row.season &&
    row.votes >= 5 &&
    Array.isArray(distribution) &&
    distribution.length === 10 &&
    distribution.every((n) => Number.isSafeInteger(n) && n >= 0) &&
    distribution.reduce((s, n) => s + n, 0) === row.votes
      ? { ...row, distribution }
      : row,
  )
}
