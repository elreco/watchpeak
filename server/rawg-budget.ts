import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// 600 attempts per UTC day leaves headroom even for a period spanning 32 UTC
// dates. This is a local limit, not a distributed quota for several machines.
const daily = 600
export function rawgBudget(file: string) {
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY, day TEXT, used INTEGER)')
  // Reserve before sending the request. Timeouts and rejected responses count too.
  const reserve = db.prepare(`
    INSERT INTO budget (id, day, used) VALUES (1, ?, 1)
    ON CONFLICT(id) DO UPDATE SET day = excluded.day,
      used = CASE WHEN excluded.day > day THEN 1 ELSE used + 1 END
    WHERE excluded.day > day OR (excluded.day = day AND used < ?)
  `)
  return {
    take(now = new Date()) {
      return reserve.run(now.toISOString().slice(0, 10), daily).changes === 1
    },
    close: () => db.close(),
  }
}

let budget: ReturnType<typeof rawgBudget> | undefined
export function reserveRawg() {
  const file = join(homedir(), '.cache', 'watchpeak', 'rawg-budget.sqlite')
  try {
    if (!budget) {
      mkdirSync(dirname(file), { recursive: true })
      budget = rawgBudget(file)
    }
    return budget.take()
  } catch {
    // Keep serving Steam and IGDB if local accounting is unavailable.
    return false
  }
}
