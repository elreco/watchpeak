import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { allocineIds } from '../shared/providerLinks.ts'

// CC0 identifiers only. Keep the table as one compact buffer on the server.
// A complete, delimited key preserves leading zeroes and distinguishes films from series.
const records = gunzipSync(readFileSync(new URL('./allocine.tsv.gz', import.meta.url)), {
  maxOutputLength: 4 * 1024 * 1024,
})
export function frenchId(title: string): number | undefined {
  if (!/^(?:movie|series)-tt\d{7,10}$/.test(title)) return
  if (allocineIds[title]) return allocineIds[title]
  const key = '\n' + title + '\t'
  const start = records.indexOf(key)
  if (start < 0) return
  const offset = start + key.length
  const value = records.toString('ascii', offset, records.indexOf(10, offset))
  if (/^[1-9]\d{0,8}$/.test(value)) return Number(value)
}
