import { useEffect, useRef, useState } from 'react'

export function useRail(content?: boolean | number, initialOverflow = true) {
  const row = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState([true, !initialOverflow])
  useEffect(() => {
    const el = row.current
    if (!el) return
    function sync() {
      if (!el) return
      const start = el.scrollLeft < 2
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
      setEdges((old) => (old[0] === start && old[1] === end ? old : [start, end]))
    }
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    el.addEventListener('scroll', sync)
    sync()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', sync)
    }
  }, [content])
  const scroll = (dir: number) => {
    const el = row.current
    if (!el || el.children.length < 2) return
    const stride =
      el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left
    if (stride) el.scrollBy({ left: dir * stride * Math.max(1, Math.round(el.clientWidth / stride)) })
  }
  return { row, edges, scroll }
}
