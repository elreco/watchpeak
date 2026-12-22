import { createClient } from '@supabase/supabase-js'
import type { Community } from '../shared/model.ts'
const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  APPLE_SERVICE_ID: appleServiceId,
} = process.env
export const config = url && key ? { url, key, appleServiceId } : null
const db = config
  ? createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null
export async function community(id: string): Promise<Community[]> {
  if (!db) throw Error('Supabase indisponible')
  const { data, error } = await db.rpc('wp_scores', { media: id }).abortSignal(AbortSignal.timeout(4500))
  if (error) throw Error('Votes indisponibles')
  return data
}
