import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [mode, digest] = process.argv.slice(2)
const raw = readFileSync(0)
if (!['--check', '--apply'].includes(mode) || createHash('sha256').update(raw).digest('hex') !== digest)
  throw Error('Expected --check or --apply and reviewed digest')
const { project, rows } = JSON.parse(raw.toString('utf8'))
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env
if (
  !key ||
  !/^[a-z]{20}$/.test(project) ||
  url !== 'https://' + project + '.supabase.co' ||
  !Array.isArray(rows) ||
  !rows.length
)
  throw Error('Invalid destination or plan')
const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key
async function restore(batch: unknown[], apply: boolean) {
  const res = await fetch(url + '/rest/v1/rpc/wp_restore_comments', {
    method: 'POST',
    headers,
    body: JSON.stringify({ batch, apply }),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw Error('Restore failed, HTTP ' + res.status)
  const result = await res.json()
  if (!['pending', 'imported', 'reactions'].every((k) => Number.isSafeInteger(result[k])))
    throw Error('Unexpected response')
  return result
}
let pending = 0,
  imported = 0,
  reactions = 0
for (let i = 0; i < rows.length; i += 400) {
  const batch = rows.slice(i, i + 400)
  const result = await restore(batch, mode === '--apply')
  if (mode === '--apply' && (await restore(batch, false)).pending !== 0) throw Error('Incomplete import')
  pending += result.pending
  imported += result.imported
  reactions += result.reactions
}
console.log({ pending, imported, reactions, verified: rows.length - pending })
