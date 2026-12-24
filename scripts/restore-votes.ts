import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Self-contained so it can run on a trusted host with its existing server key.
// Read the reviewed file over stdin. No raw database errors or records in logs.
type Vote = {
  user_id: string
  title_id: string
  season: number
  episode: number
  score: number
  is_private: boolean
}
type Archived = {
  user_id: string
  media_type: string
  tmdb_tv_id: number
  season_number: number
  episode_number: number
  movie_id: number
  updated_at: string
  rating: number
  reason: string
}
type Plan = {
  project: string
  report: { rows: number }
  votes: Vote[]
  before: Vote[]
  archive: Archived[]
}
type Table = 'wp_votes' | 'wp_vote_archive'
type Call = (table: Table, query: string, rows?: unknown[]) => Promise<Response>
const activeKey = (v: Vote) => [v.user_id, v.title_id, v.season, v.episode].join(':')
const activeValue = (v: Vote) => [v.score, v.is_private].join(':')
const historyKey = (v: Archived) =>
  [v.user_id, v.media_type, v.tmdb_tv_id, v.season_number, v.episode_number, v.movie_id].join(':')
const historyValue = (v: Archived) => [v.rating, Date.parse(v.updated_at), v.reason].join(':')

export async function restore(plan: Plan, call: Call, apply = false) {
  if (plan.votes.length + plan.archive.length !== plan.report.rows) throw Error('Incomplete snapshot')
  async function check<T>(
    table: Table,
    rows: T[],
    key: (r: T) => string,
    value: (r: T) => string,
    required: T[] = [],
  ) {
    const expected = new Map([...rows, ...required].map((r) => [key(r), value(r)]))
    if (expected.size !== rows.length + required.length) throw Error('Duplicate target key')
    const order =
      table === 'wp_votes'
        ? 'user_id,title_id,season,episode'
        : 'user_id,media_type,tmdb_tv_id,season_number,episode_number,movie_id'
    const fields = table === 'wp_votes' ? 'score,is_private' : 'rating,updated_at,reason'
    let scanned = 0,
      changed = 0
    for (;;) {
      const res = await call(
        table,
        '?select=' + order + ',' + fields + '&order=' + order + '&limit=1000&offset=' + scanned,
      )
      if (!res.ok) throw Error('Read failed on ' + table + ' (' + res.status + ')')
      const data: T[] = await res.json()
      if (!data.length) break
      for (const row of data) {
        const id = key(row)
        if (expected.has(id) && expected.get(id) !== value(row)) changed++
        expected.delete(id)
      }
      scanned += data.length
    }
    if (changed || required.some((r) => expected.has(key(r))))
      throw Error('Destination changed. No overwrites allowed. Review the snapshot.')
    return { scanned, pending: rows.filter((r) => expected.has(key(r))) }
  }
  async function inspect() {
    const votes = await check('wp_votes', plan.votes, activeKey, activeValue, plan.before)
    const archive = await check('wp_vote_archive', plan.archive, historyKey, historyValue)
    return { votes, archive }
  }
  const state = await inspect()
  const pending = state.votes.pending.length + state.archive.pending.length
  if (!apply) return { pending, votes: state.votes.scanned, archive: state.archive.scanned }
  for (const [table, rows] of [
    ['wp_vote_archive', state.archive.pending],
    ['wp_votes', state.votes.pending],
  ] as const) {
    for (let i = 0; i < rows.length; i += 400) {
      const response = await call(table, '', rows.slice(i, i + 400))
      if (!response.ok)
        throw Error(
          'Insert failed on ' + table + ' at batch ' + (i / 400 + 1) + ' (' + response.status + ')',
        )
      await response.body?.cancel()
    }
  }
  const after = pending ? await inspect() : state
  if (after.votes.pending.length || after.archive.pending.length) throw Error('Incomplete destination')
  return {
    pending: 0,
    verified: plan.report.rows,
    retained: plan.before.length,
    votes: after.votes.scanned,
    archive: after.archive.scanned,
  }
}

if (import.meta.main) {
  const [mode, hash] = process.argv.slice(2)
  if (!['--check', '--apply'].includes(mode) || !hash)
    throw Error('Expected --check or --apply and the reviewed digest')
  const file = readFileSync(0)
  if (createHash('sha256').update(file).digest('hex') !== hash) throw Error('Wrong plan digest')
  const plan: Plan = JSON.parse(file.toString('utf8'))
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SECRET_KEY
  if (!key || !/^[a-z]{20}$/.test(plan.project) || url !== 'https://' + plan.project + '.supabase.co')
    throw Error('Wrong project or missing server key')
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
    Prefer: 'resolution=ignore-duplicates,return=minimal',
  }
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key
  const result = await restore(
    plan,
    (table, query, rows) =>
      fetch(url + '/rest/v1/' + table + query, {
        headers,
        method: rows ? 'POST' : 'GET',
        body: rows ? JSON.stringify(rows) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      }),
    mode === '--apply',
  )
  console.log(result)
}
