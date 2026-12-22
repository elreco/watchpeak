import { existsSync, readFileSync } from 'node:fs'

// Each installation can generate its own catalogue without modifying the public fixtures.
export function snapshot<T>(name: 'selection' | 'editorial'): T {
  const local = new URL('./' + name + '.local.json', import.meta.url)
  const file = existsSync(local) ? local : new URL('./' + name + '.json', import.meta.url)
  return JSON.parse(readFileSync(file, 'utf8'))
}
