import { useState, useEffect, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { avatarKey, type Portrait } from '../shared/avatars.ts'

// The header only needs a design, colour and one letter. Never cache a profile, bio or rating here.
type Snapshot = { at: number; initial: string; avatar?: string; tint: number }
const ttl = 5 * 60_000
export function usePortrait(db: SupabaseClient | undefined, userId?: string) {
  const key = userId ? 'wp.portrait.' + userId : ''
  const [current, set] = useState<{ key: string; person?: Portrait }>()
  const revision = useRef(0)
  function publish(data: Snapshot, store: boolean) {
    set({
      key,
      person: data.initial
        ? { handle: data.initial.slice(0, 1), tint: data.tint, avatar: avatarKey(data.avatar) }
        : undefined,
    })
    if (store)
      try {
        localStorage.setItem(key, JSON.stringify(data))
      } catch {}
  }
  useEffect(() => {
    if (!key || !db) {
      set(undefined)
      return
    }
    const cancel = new AbortController()
    let loading = false,
      checked = 0
    function refresh() {
      if (loading || (checked && Date.now() - checked < ttl)) return
      try {
        const cache: Snapshot = JSON.parse(localStorage.getItem(key) ?? 'null')
        if (
          cache &&
          typeof cache.initial === 'string' &&
          cache.at <= Date.now() &&
          Date.now() - cache.at < ttl
        ) {
          checked = cache.at
          publish(cache, false)
          return
        }
      } catch {}
      loading = true
      const before = revision.current
      db!
        .rpc('wp_community_page', { op: 'identity', args: {} })
        .abortSignal(AbortSignal.any([cancel.signal, AbortSignal.timeout(8000)]))
        .then(({ data, error }) => {
          loading = false
          if (error || cancel.signal.aborted || revision.current !== before) return
          checked = Date.now()
          publish(
            { at: checked, initial: data?.initial ?? '', avatar: data?.avatar, tint: data?.tint ?? 0 },
            true,
          )
        })
    }
    function sync(event: StorageEvent) {
      if (event.key !== key) return
      revision.current++
      checked = 0
      loading = false
      refresh()
    }
    refresh()
    window.addEventListener('storage', sync)
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      cancel.abort()
      window.removeEventListener('storage', sync)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [key, db])
  return {
    portrait: current?.key === key ? current.person : undefined,
    savedPortrait(person: Portrait) {
      if (!key) return
      revision.current++
      publish(
        { at: Date.now(), initial: person.handle.slice(0, 1), avatar: person.avatar, tint: person.tint },
        true,
      )
    },
  }
}
