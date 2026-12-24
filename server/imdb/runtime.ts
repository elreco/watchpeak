import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Title } from '../../shared/model.ts'
import { databasePath, releaseStatus } from './dataset.ts'
import { openDataset } from './reader.ts'

const job = fileURLToPath(new URL('../../scripts/imdb-sync.ts', import.meta.url))
const run = () =>
  promisify(execFile)(process.execPath, ['--max-old-space-size=96', job], {
    timeout: 420000,
    // The importer only needs its cache directory. Never pass application credentials.
    env: { HOME: homedir() },
  })

// Poll more often around the next expected daily publication.
export function checkMinutes(publishedAt?: number, now = Date.now()) {
  return publishedAt !== undefined && now - publishedAt >= 22 * 3600000 ? 1 : 5
}

type Reader = ReturnType<typeof openDataset>
export async function watchDataset(mode: 'personal' | 'display') {
  let current: Reader | undefined
  if (mode === 'display' && process.env.FLY_APP_NAME) {
    // An idle auto-stop may interrupt an import. Only this process builds the machine's cache.
    const dir = dirname(databasePath)
    for (const name of await readdir(dir).catch(() => []))
      if (/^ratings\.sqlite\.[a-f\d-]{36}\.tmp(?:-journal)?$/.test(name))
        await rm(join(dir, name), { force: true }).catch(() => {})
  }
  if (existsSync(databasePath)) {
    try {
      current = openDataset(databasePath, mode)
    } catch (error) {
      if (mode === 'personal') throw error
      await rename(databasePath, databasePath + '.invalid').catch(() => {})
    }
  }
  if (!current && mode === 'personal') {
    await run()
    current = openDataset(databasePath, mode)
  }

  // Never block the public HTTP listener or rebuild inside a request.
  // An unsuccessful refresh leaves the previous generation and its deadline intact.
  async function check() {
    let failed = false
    try {
      const state = current ? await releaseStatus(current.info) : 'ready'
      if (state === 'ready') await run()
      // Also pick up atomic replacements from a separate local imdb:sync run.
      const next = openDataset(databasePath, mode)
      if (state === 'current' && next.info.etag === current?.info.etag) next.confirm()
      if (state === 'ready' && mode === 'display') {
        try {
          if ((await releaseStatus(next.info)) === 'current') next.confirm()
        } catch {
          /* The unconfirmed file keeps its normal expiry. */
        }
      }
      if (next.info.etag !== current?.info.etag)
        console.log(
          'IMDb ·',
          next.info.runDate,
          '·',
          next.info.totalRatings,
          'notes ·',
          next.info.totalEpisodes,
          'épisodes',
        )
      current?.close()
      current = next
    } catch {
      failed = true
      console.warn('IMDb · synchronisation indisponible, nouvel essai prévu')
    } finally {
      schedule(failed ? 5 : checkMinutes(current?.info.publishedAt))
    }
  }
  function schedule(minutes: number) {
    setTimeout(check, minutes * 60000).unref()
  }
  void check()
  return () => current
}

// A deployment has to opt in separately. The personal API never registers here.
let display: (() => Reader | undefined) | undefined
export async function startDisplay() {
  if (process.env.IMDB_DAILY_DISPLAY === 'licensed') display = await watchDataset('display')
}
export function displayRatings(title: Title) {
  return display?.()?.enhance(title) ?? title
}
