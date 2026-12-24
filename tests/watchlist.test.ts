import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { type Card } from '../shared/model.ts'
import {
  guestKey,
  pendingKey,
  listSession,
  readGuests,
  type ListState,
  type Pull,
} from '../src/watchlist.ts'

class BrowserStorage implements Storage {
  data = new Map<string, string>()
  get length() {
    return this.data.size
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  clear() {
    this.data.clear()
  }
}
const a: Card = { id: 'series-tt0903747', name: 'Breaking Bad', year: '2008', kind: 'series' }
const b: Card = { id: 'movie-tt0816692', name: 'Interstellar', kind: 'movie', year: '2014' }
const c: Card = { id: 'game-3', name: 'Game', year: '2025', kind: 'game' }
function service(...items: Card[]) {
  const db = new Map(items.map((item) => [item.id, item]))
  const requests: Parameters<Pull>[] = []
  let version = 1
  const pull: Pull = async (edits, known) => {
    requests.push([edits, known])
    for (const edit of edits) {
      if ('remove' in edit) {
        if (db.delete(edit.id)) version++
      } else if (!db.has(edit.id)) {
        db.set(edit.id, edit)
        version++
      }
    }
    const revision = String(version)
    return { revision, items: known === revision ? null : [...db.values()].reverse() }
  }
  return { db, requests, pull }
}

function device(
  pull: Pull,
  store = new BrowserStorage(),
  user: string | undefined = 'alice',
  tab = new BrowserStorage(),
) {
  const states: ListState[] = []
  const session = listSession(store, user || undefined, pull, (s) => states.push(s), tab)
  const last = () => states.at(-1)!
  const ids = () => last().items.map((i) => i.id)
  async function wait(phase: ListState['phase'] = 'synced') {
    for (let i = 0; i < 200 && last()?.phase !== phase; i++) await delay(5)
    assert.equal(last()?.phase, phase)
  }
  return { ...session, last, ids, states, wait }
}
test('Les anciens favoris sont repris une fois par appareil, sans dupliquer les titres ni importer de notes', async () => {
  const store = new BrowserStorage()
  const tab = new BrowserStorage()
  const api = service(b)
  store.setItem(
    guestKey,
    JSON.stringify([
      { ...a, ratings: [1, 2], poster: 'javascript:0' },
      b,
      a,
      null,
      { id: 'unknown', name: 'bogus' },
    ]),
  )
  const guest = device(api.pull, store, '', tab)
  await guest.start()
  assert.deepEqual(guest.ids(), [a.id, b.id])
  assert.equal(guest.last().items[0].poster, undefined)
  assert.equal(api.requests.length, 0)
  guest.toggle(c)
  guest.close()
  assert.equal(readGuests(store).length, 3)
  const login = device(api.pull, store, 'alice', tab)
  await login.start()
  assert.deepEqual(login.ids(), [c.id, a.id, b.id])
  assert.equal(store.length, 0)
  assert.equal('ratings' in api.db.get(a.id)!, false)
  login.close()
  const other = service()
  const second = device(other.pull, store, 'bob', tab)
  await second.start()
  assert.deepEqual(second.ids(), [])
  assert.deepEqual(other.requests, [[[], null]])
  assert.ok(second.states.every((s) => !s.items.length))
})

test('Un écran ancien envoie uniquement sa modification et ne restaure pas les titres retirés ailleurs', async () => {
  const api = service(a)
  const laptop = device(api.pull)
  const phone = device(api.pull)
  await Promise.all([laptop.start(), phone.start()])
  phone.toggle(a)
  await phone.wait()
  laptop.toggle(b)
  await laptop.wait()
  await phone.refresh()
  assert.deepEqual(laptop.ids(), [b.id])
  assert.deepEqual(phone.ids(), [b.id])
  phone.toggle(c)
  await phone.wait()
  await laptop.refresh()
  assert.deepEqual(laptop.ids(), [c.id, b.id])
  assert.equal(api.requests.at(-1)?.[0].length, 0)
})

test('Après une coupure, la reprise conserve le retrait et l’ajout même après une navigation', async () => {
  const api = service(a, b)
  const store = new BrowserStorage()
  const tab = new BrowserStorage()
  let online = true
  const request: Pull = (...args) => (online ? api.pull(...args) : Promise.reject(Error('offline')))
  const first = device(request, store, 'alice', tab)
  await first.start()
  assert.deepEqual(first.ids(), [b.id, a.id])
  online = false
  first.toggle(a)
  await first.wait('offline')
  first.toggle(c)
  await first.wait('offline')
  first.close()
  const next = device(request, store, 'alice', tab)
  await next.start()
  assert.deepEqual(next.ids(), [c.id, b.id])
  assert.equal(next.last().phase, 'offline')
  const other = service()
  await device(other.pull, store, 'bob').start()
  assert.equal(other.db.size, 0)
  online = true
  await next.refresh()
  assert.deepEqual(next.ids(), [c.id, b.id])
  assert.equal(store.length, 0)
  await device(request, store, 'alice', tab).start()
  assert.deepEqual(api.requests.at(-1), [[], '3'])
})

test('Un accusé tardif ne peut pas effacer une modification plus récente du même titre', async () => {
  const api = service()
  const hold = Promise.withResolvers<void>()
  const sent = Promise.withResolvers<void>()
  const store = new BrowserStorage()
  const list = device(async (changes, known) => {
    if (changes.length && !('remove' in changes[0])) {
      sent.resolve()
      await hold.promise
    }
    return api.pull(changes, known)
  }, store)
  await list.start()
  list.toggle(a)
  await sent.promise
  list.toggle(a)
  assert.deepEqual(list.ids(), [])
  hold.resolve()
  await list.wait()
  assert.deepEqual(list.ids(), [])
  assert.equal(api.db.size, 0)
  assert.equal(store.getItem(pendingKey('alice') + a.id), null)
  assert.deepEqual(api.requests.at(-1)?.[0], [{ id: a.id, remove: true }])
})

test('Une réponse après déconnexion ne restaure aucune donnée sur le compte suivant', async () => {
  const api = service(a)
  const store = new BrowserStorage()
  const tab = new BrowserStorage()
  const hold = Promise.withResolvers<void>()
  const sent = Promise.withResolvers<void>()
  const list = device(
    async (...args) => {
      sent.resolve()
      await hold.promise
      return api.pull(...args)
    },
    store,
    'alice',
    tab,
  )
  const flight = list.start()
  await sent.promise
  list.close()
  hold.resolve()
  await flight
  assert.equal(tab.length, 0)
  assert.ok(list.states.every((s) => !s.items.length))
  const guest = device(api.pull, store, '', tab)
  await guest.start()
  assert.deepEqual(guest.ids(), [])
})

test('Les grandes listes sont importées en lots et les suppressions en attente ont priorité', async () => {
  const store = new BrowserStorage()
  const api = service(a)
  const offline = device(async () => {
    throw Error('offline')
  }, store)
  await offline.start()
  offline.toggle(a)
  await offline.wait('offline')
  offline.toggle(a)
  await offline.wait('offline')
  offline.close()
  store.setItem(
    guestKey,
    JSON.stringify([a, ...Array.from({ length: 220 }, (_, i) => ({ ...c, id: 'game-' + (i + 1) }))]),
  )
  const next = device(api.pull, store)
  await next.start()
  assert.deepEqual(
    api.requests.map(([edits]) => edits.length),
    [100, 100, 21],
  )
  assert.equal(next.ids().length, 220)
  assert.equal(api.db.has(a.id), false)
  assert.equal(store.length, 0)
})

test('Une session connectée peut écrire même quand le stockage navigateur est désactivé', async () => {
  const api = service()
  let state: ListState | undefined
  const list = listSession(undefined, 'alice', api.pull, (value) => {
    state = value
  })
  await list.start()
  list.toggle(b)
  for (let i = 0; i < 200 && state?.phase !== 'synced'; i++) await delay(5)
  assert.equal(state?.phase, 'synced')
  assert.equal(api.db.get(b.id)?.name, b.name)
})

test('Une liste vide déjà synchronisée ne repasse pas par le chargement', async () => {
  const api = service(a)
  const store = new BrowserStorage()
  const tab = new BrowserStorage()
  const list = device(api.pull, store, 'alice', tab)
  await list.start()
  list.toggle(a)
  assert.deepEqual(list.ids(), [])
  assert.equal(list.last().phase, 'syncing')
  await list.wait()
  list.close()
  const reopened = device(api.pull, store, 'alice', tab)
  await reopened.start()
  assert.ok(reopened.states.every((s) => s.phase !== 'loading'))
  assert.deepEqual(reopened.ids(), [])
  reopened.close()
})
