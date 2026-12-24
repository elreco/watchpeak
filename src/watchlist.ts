import { validId, type Card } from '../shared/model.ts'

const snapshotKey = 'watchpeak.snapshot.v1'
export const guestKey = 'watchpeak.saved.v1'
export const pendingKey = (user: string) => 'watchpeak.edits.v1.' + user + '.'
export type ListState = {
  items: Card[]
  phase: 'loading' | 'guest' | 'synced' | 'syncing' | 'offline' | 'failed'
}
type Edit = Card | { id: string; remove: true }
type Change = { token: string; edit: Edit; order: number }
export type Pull = (
  changes: Edit[],
  known: string | null,
) => Promise<{ revision: string; items: unknown[] | null }>

// Only keep the fields a shelf needs. Never persist ratings, votes or account data.
export function listCard(value: unknown): Card | undefined {
  if (!value || typeof value !== 'object') return
  const { id, name, year, poster } = value as Partial<Card>
  if (typeof id !== 'string' || !validId.test(id) || typeof name !== 'string' || !name.trim()) return
  const kind = id.split('-')[0]
  return {
    id,
    kind: kind === 'tv' ? 'series' : (kind as Card['kind']),
    name: name.trim().slice(0, 300).toWellFormed(),
    year: typeof year === 'string' ? year.slice(0, 24).toWellFormed() : '',
    poster:
      typeof poster === 'string' &&
      poster.length <= 800 &&
      /^https:\/\/[a-zA-Z0-9.-]+\//.test(poster) &&
      !poster.includes('metahub.space')
        ? poster
        : undefined,
  }
}
function cards(rows: unknown[]) {
  const found = new Map<string, Card>()
  for (const row of rows) {
    const item = listCard(row)
    if (item && !found.has(item.id)) found.set(item.id, item)
  }
  return [...found.values()]
}
export function readGuests(storage?: Storage) {
  try {
    const data = JSON.parse(storage?.getItem(guestKey) ?? '[]')
    return Array.isArray(data) ? cards(data) : []
  } catch {
    return []
  }
}
function merged(base: Card[], edits: Change[]) {
  const changed = new Set(edits.map((c) => c.edit.id))
  const added = edits.flatMap(({ edit }) => ('remove' in edit ? [] : [edit])).reverse()
  return [...added, ...base.filter((item) => !changed.has(item.id))]
}

export function listSession(
  storage: Storage | undefined,
  user: string | undefined,
  pull: Pull,
  publish: (state: ListState) => void,
  tab?: Storage,
) {
  const prefix = user ? pendingKey(user) : ''
  let remote = user ? [] : readGuests(storage)
  let known: string | null = null
  // Cache only the verified response in this tab. The server remains authoritative.
  try {
    const snapshot = JSON.parse(tab?.getItem(snapshotKey) ?? 'null')
    if (
      user &&
      snapshot?.user === user &&
      typeof snapshot.revision === 'string' &&
      Array.isArray(snapshot.items)
    ) {
      remote = cards(snapshot.items)
      if (remote.length === snapshot.items.length) known = snapshot.revision
    } else if (snapshot) tab?.removeItem(snapshotKey)
  } catch {}
  let edits = new Map<string, Change>()
  let active = true,
    running = false,
    again = false,
    volatile = false
  let order = 0
  const current = () => merged(remote, [...edits.values()])
  function emit(phase: ListState['phase']) {
    if (!active) return
    const items = current()
    // A confirmed empty list stays empty even while the last removal is sent.
    const unread = phase === 'syncing' && known === null && !items.length
    publish({ items, phase: unread ? 'loading' : phase })
  }
  function put(edit: Edit) {
    const token =
      crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
    order = Math.max(order + 1, Date.now())
    const change = { edit, token, order }
    edits.delete(edit.id)
    edits.set(edit.id, change)
    try {
      if (!storage) throw Error()
      storage.setItem(prefix + edit.id, JSON.stringify(change))
    } catch {
      volatile = true
    }
  }
  function restore() {
    if (!storage || volatile) return
    const pending = new Map<string, Change>()
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (!key?.startsWith(prefix)) continue
        let value
        try {
          value = JSON.parse(storage.getItem(key) ?? 'null')
        } catch {
          continue
        }
        const id = key.slice(prefix.length)
        if (!validId.test(id) || id !== value?.edit?.id || typeof value.token !== 'string') continue
        const edit: Edit | undefined =
          value.edit.remove === true ? { id, remove: true } : listCard(value.edit)
        const position = Number.isSafeInteger(value.order) ? value.order : 0
        order = Math.max(order, position)
        if (edit) pending.set(id, { token: value.token, edit, order: position })
      }
      // Storage.key() does not guarantee insertion order, including for large imports.
      edits = new Map([...pending].sort((a, b) => a[1].order - b[1].order))
    } catch {
      volatile = true
    }
  }
  function acknowledge(batch: Change[]) {
    for (const { edit, token } of batch) {
      if (edits.get(edit.id)?.token !== token) continue
      edits.delete(edit.id)
      const key = prefix + edit.id
      try {
        if (storage && JSON.parse(storage.getItem(key) ?? 'null')?.token === token)
          storage.removeItem(key)
      } catch {
        volatile = true
      }
    }
  }
  async function transmit() {
    if (!active) return
    restore()
    do {
      again = false
      const batch = [...edits.values()].slice(0, 100)
      if (batch.length) emit('syncing')
      else if (!known) emit('loading')
      const response = await pull(
        batch.map((c) => c.edit),
        known,
      )
      if (!active) return
      if (
        typeof response?.revision !== 'string' ||
        !response.revision ||
        (!Array.isArray(response.items) && (response.items !== null || response.revision !== known))
      )
        throw Error('Liste invalide')
      if (response.items) {
        remote = cards(response.items)
        try {
          tab?.setItem(snapshotKey, JSON.stringify({ user, revision: response.revision, items: remote }))
        } catch {}
      }
      known = response.revision
      acknowledge(batch)
      restore()
    } while (active && (edits.size || again))
    emit('synced')
  }
  async function refresh() {
    if (!active) return
    if (!user) {
      remote = readGuests(storage)
      emit('guest')
      return
    }
    if (running) {
      again = true
      return
    }
    running = true
    try {
      // Serialise same-account tabs when Web Locks are available.
      if (typeof navigator !== 'undefined' && navigator.locks)
        await navigator.locks.request(prefix, transmit)
      else await transmit()
    } catch {
      emit(volatile ? 'failed' : 'offline')
    } finally {
      running = false
    }
  }
  function toggle(input: Card) {
    const item = listCard(input)
    if (!active || !item) return
    if (!user) {
      const guests = readGuests(storage)
      const next = guests.some((c) => c.id === item.id)
        ? guests.filter((c) => c.id !== item.id)
        : [item, ...guests]
      try {
        if (!storage) throw Error()
        storage.setItem(guestKey, JSON.stringify(next))
        remote = next
        emit('guest')
      } catch {
        emit('failed')
      }
      return
    }
    put(current().some((c) => c.id === item.id) ? { id: item.id, remove: true } : item)
    emit('syncing')
    void refresh()
  }
  async function start() {
    if (user) {
      restore()
      // Claim guest saves once, after durable per-account queuing. Never copy a
      // previously synchronised list into another account on a shared browser.
      const guests = readGuests(storage)
      if (guests.length) {
        for (const item of guests.reverse()) if (!edits.has(item.id)) put(item)
        if (!volatile)
          try {
            storage?.removeItem(guestKey)
          } catch {
            volatile = true
          }
      }
      emit(edits.size || known ? 'syncing' : 'loading')
    }
    await refresh()
  }
  return {
    start,
    refresh,
    toggle,
    close() {
      active = false
    },
  }
}
