import { useEffect, useState } from 'react'
import { detailRefreshMs } from '../shared/freshness.ts'
import type { Title } from '../shared/model.ts'
import { displayTitle } from './loading.ts'

type Result<T> = { url: string; observedAt?: number; data?: T; pending: boolean; error: boolean }
type Options<T> = {
  delay?: number
  interval?: number
  initial?: T
  revalidate?: boolean
  merge?: (previous: T, incoming: T, now: number) => T
}
export function useTitle(id: string, initial?: Title) {
  return useResource<Title>(id ? '/ui/title/' + id : '', {
    interval: detailRefreshMs,
    initial,
    revalidate: initial?.cached,
    merge: displayTitle,
  })
}

export function useResource<T>(url: string, options: Options<T> = {}) {
  const { delay = 0, interval = 0, initial, revalidate = false, merge } = options
  const [{ attempt, manual }, retry] = useState({ attempt: 0, manual: false })
  const [result, setResult] = useState<Result<T> | undefined>(() =>
    initial !== undefined ? { data: initial, url, pending: revalidate, error: false } : undefined,
  )
  useEffect(() => {
    if (!url) {
      setResult(undefined)
      return
    }
    let last = Date.now()
    const refresh = () => {
      if (interval && !document.hidden && Date.now() - last >= interval) {
        last = Date.now()
        retry(({ attempt }) => ({ attempt: attempt + 1, manual: false }))
      }
    }
    const timerId = interval ? setInterval(refresh, interval) : undefined
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('online', refresh)
    function stopRefresh() {
      clearInterval(timerId)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('online', refresh)
    }
    if (initial !== undefined && !revalidate && attempt === 0) return stopRefresh
    const cancel = new AbortController()
    // Keep the content and its original observation time during a refresh.
    // A different URL must never inherit the old title or search results.
    setResult((last) =>
      last?.url === url && last.data !== undefined
        ? { ...last, pending: true }
        : { url, pending: true, error: false },
    )
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(25000)]),
        })
        if (!response.ok) throw Error()
        const data: T = await response.json()
        if (cancel.signal.aborted) return
        const now = Date.now()
        const observedAt = Number(response.headers.get('X-Observed-At')) || undefined
        setResult((last) => ({
          url,
          data:
            merge && last?.url === url && last.data !== undefined ? merge(last.data, data, now) : data,
          observedAt,
          pending: false,
          error: false,
        }))
      } catch {
        if (!cancel.signal.aborted)
          setResult((last) => ({
            ...(last?.url === url ? last : undefined),
            url,
            pending: false,
            error: true,
          }))
      }
    }, delay)
    return () => {
      stopRefresh()
      clearTimeout(timer)
      cancel.abort()
    }
  }, [url, attempt, delay, interval, initial, revalidate, merge])
  const current = result?.url === url ? result : undefined
  const pending = current?.pending ?? !!url
  return {
    revision: attempt,
    manual,
    data: current?.data,
    observedAt: current?.observedAt,
    pending,
    loading: pending && current?.data === undefined,
    refreshing: pending && current?.data !== undefined,
    error: !!current?.error,
    retry: () => retry(({ attempt }) => ({ attempt: attempt + 1, manual: true })),
  }
}
