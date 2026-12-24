import { createClient } from '@supabase/supabase-js'
import { refreshMs } from '../shared/freshness.ts'
import { cached, dated } from './network.ts'
import type { Community } from '../shared/model.ts'
const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  APPLE_SERVICE_ID: appleServiceId,
} = process.env
const personal = process.argv.includes('--imdb-personal')
export const config = !personal && url && key ? { url, key, appleServiceId } : null
const db = config
  ? createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null
// Only successful public aggregates live here. An empty RPC result is a
// withdrawal, not a failed read. Never persist these aggregates on disk.
const last = new Map<string, Community[]>()
export async function community(id: string): Promise<Community[]> {
  if (personal) return []
  if (!db) throw Error('Supabase indisponible')
  // Only public counts and averages, including empty results. SSR, charts, cards
  // and community APIs share one in-flight request per title and machine.
  return cached('community:' + id, refreshMs, async () => {
    try {
      const { data, error } = await db
        .rpc('wp_scores', { media: id })
        .abortSignal(AbortSignal.timeout(4500))
      if (error || !Array.isArray(data)) throw Error('Votes indisponibles')
      last.delete(id)
      if (last.size >= 128) last.delete(last.keys().next().value!)
      last.set(id, dated(data, Date.now()))
      return data
    } catch (error) {
      const previous = last.get(id)
      if (previous) return previous
      throw error
    }
  })
}
