import { useEffect, useState } from 'react'
export function useClock() {
  const [now, tick] = useState(0)
  useEffect(() => {
    const update = () => tick(Date.now())
    update()
    const timer = setInterval(update, 10000)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('pageshow', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pageshow', update)
    }
  }, [])
  return now
}
