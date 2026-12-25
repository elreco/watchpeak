import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Card } from '../shared/model.ts'
import { guestKey, listSession, pendingKey, type ListState } from './watchlist.ts'

export function useWatchlist(
  db: SupabaseClient | undefined,
  user: string | undefined,
  ready: boolean,
  path: string,
  listDialog: boolean,
) {
  const [state, setState] = useState<ListState & { owner?: string }>({ items: [], phase: 'loading' })
  const session = useRef<ReturnType<typeof listSession> | null>(null)
  const queued = useRef<Card[]>([])
  const lastRead = useRef(0)
  useEffect(() => {
    if (!ready || (user && !db)) return
    let storage: Storage | undefined, tab: Storage | undefined
    try {
      tab = window.sessionStorage
    } catch {}
    try {
      storage = window.localStorage
    } catch {}
    const controller = new AbortController()
    const list = listSession(
      storage,
      user,
      async (changes, known) => {
        lastRead.current = Date.now()
        const { data, error } = await db!
          .rpc('wp_sync_list', { owner_id: user, changes, known })
          .abortSignal(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
        if (error) throw error
        return data
      },
      (value) => setState({ ...value, owner: user }),
      tab,
    )
    session.current = list
    void list.start()
    for (const item of queued.current.splice(0)) list.toggle(item)
    let timer: number | undefined
    lastRead.current = Date.now()
    function update() {
      if (document.hidden) return
      lastRead.current = Date.now()
      void list.refresh()
    }
    function focus() {
      if (Date.now() - lastRead.current > 500) update()
    }
    function onStorage(e: StorageEvent) {
      if (user ? !e.key?.startsWith(pendingKey(user)) || e.newValue !== null : e.key !== guestKey) return
      clearTimeout(timer)
      timer = window.setTimeout(update, 100)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('online', update)
    window.addEventListener('focus', focus)
    window.addEventListener('pageshow', focus)
    document.addEventListener('visibilitychange', focus)
    return () => {
      session.current = null
      list.close()
      controller.abort()
      clearTimeout(timer)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('online', update)
      window.removeEventListener('focus', focus)
      window.removeEventListener('pageshow', focus)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [ready, user, db])
  // Recheck an open counter without starting a second session or a permanent socket.
  useEffect(() => {
    if (!ready || !user || !(listDialog || path === '/watchlist' || path === '/workspace')) return
    const check = () => {
      if (!document.hidden && Date.now() - lastRead.current > 1000) void session.current?.refresh()
    }
    if (listDialog) check()
    const timer = window.setInterval(check, listDialog ? 15000 : 60000)
    return () => window.clearInterval(timer)
  }, [ready, user, path, listDialog])
  const active: ListState = ready && state.owner === user ? state : { items: [], phase: 'loading' }
  return {
    ...active,
    toggle(item: Card) {
      if (session.current) session.current.toggle(item)
      else queued.current.push(item)
    },
    retry() {
      void session.current?.refresh()
    },
  }
}
export type Watchlist = ReturnType<typeof useWatchlist>
