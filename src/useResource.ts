import { useEffect, useState } from 'react'

type Result<T> = { url: string; observedAt?: number; data?: T; pending: boolean; error: boolean }
export function useResource<T>(url: string, delay = 0, interval = 0, initial?: T) {
  const [attempt, retry] = useState(0)
  const [result, setResult] = useState<Result<T> | undefined>(() =>
    initial ? { data: initial, url, pending: false, error: false } : undefined,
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
        retry((n) => n + 1)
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
    if (initial && attempt === 0) return stopRefresh
    const cancel = new AbortController()
    setResult((last) => ({
      url,
      pending: true,
      error: false,
      data: last?.url === url ? last.data : undefined,
      observedAt: last?.url === url ? last.observedAt : undefined,
    }))
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(25000)]),
        })
        if (!response.ok) throw Error()
        const data = await response.json()
        if (!cancel.signal.aborted)
          setResult({
            url,
            data,
            observedAt: Number(response.headers.get('X-Observed-At')) || undefined,
            pending: false,
            error: false,
          })
      } catch {
        if (!cancel.signal.aborted)
          setResult((last) => ({ url, data: last?.data, pending: false, error: true }))
      }
    }, delay)
    return () => {
      stopRefresh()
      clearTimeout(timer)
      cancel.abort()
    }
  }, [url, attempt, delay, interval, initial])
  const current = result?.url === url ? result : undefined
  return {
    revision: attempt,
    data: current?.data,
    observedAt: current?.observedAt,
    pending: current?.pending ?? !!url,
    error: !!current?.error,
    retry: () => retry((n) => n + 1),
  }
}
