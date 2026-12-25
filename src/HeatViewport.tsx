import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, ChevronsDown, ChevronsUp } from 'lucide-react'
import { useLocale } from './Locale.tsx'
import { IconButton } from './ui/components.tsx'
import { heatWindow } from './heatmap.ts'

export function HeatViewport({
  seasons,
  episodes,
  orientation,
  children,
}: {
  seasons: string[]
  episodes: number[]
  orientation: string | null
  children: ReactNode
}) {
  const { tr } = useLocale()
  const viewport = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<
    (NonNullable<ReturnType<typeof heatWindow>> & { flipped: boolean }) | null
  >(null)
  const [outside, setOutside] = useState<number>()
  const [vertical, setVertical] = useState<'more' | 'top' | null>(null)
  const seasonKey = seasons.join(',')
  const n = episodes.length
  const total = seasons.length
  useLayoutEffect(() => {
    const el = viewport.current!
    const expanded = el.closest<HTMLElement>('.wide .chart')
    const grid = el.querySelector<HTMLElement>('.heat')!
    const corner = grid.querySelector<HTMLElement>('.heatCorner')!
    const average = grid.querySelector<HTMLElement>('.avgLabel')!
    let flipped: boolean
    let width: number
    function sync() {
      const bottom = el.scrollHeight - el.clientHeight
      setVertical(bottom <= 1 ? null : el.scrollTop >= bottom - 1 ? 'top' : 'more')
      const current = heatWindow(width, flipped ? total : n, el.scrollLeft)
      setPage((prev) => {
        if (!current) return null
        if (
          prev &&
          prev.first === current.first &&
          prev.last === current.last &&
          prev.pitch === current.pitch &&
          flipped === prev.flipped
        )
          return prev
        return { ...current, flipped }
      })
    }
    function measure() {
      if (!el.clientWidth) return
      // Leave space for the actual translated toolbar, legend and paging controls.
      if (expanded) setOutside(expanded.offsetHeight - el.offsetHeight)
      // Read the same CSS layout that handled the first server-rendered paint.
      const transposed = getComputedStyle(grid).gridAutoFlow === 'column'
      if (flipped !== transposed) el.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      flipped = transposed
      width = el.clientWidth - corner.offsetWidth - (flipped ? 0 : average.offsetWidth)
      sync()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(grid)
    if (expanded) observer.observe(expanded)
    el.addEventListener('scroll', sync, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', sync)
    }
  }, [orientation, n, total, seasonKey])

  function revealGrid() {
    // The paging controls may be visible while the site header covers the axes.
    const el = viewport.current!
    el.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return el
  }
  function moveColumns(direction: number) {
    if (!page) return
    const el = revealGrid()
    const target = page.first + direction * (page.last - page.first + 1)
    el.scrollTo({ left: Math.max(0, target) * page.pitch })
  }
  function moveRows() {
    const el = revealGrid()
    const style = getComputedStyle(el)
    const height =
      el.clientHeight - parseFloat(style.scrollPaddingTop) - parseFloat(style.scrollPaddingBottom)
    el.scrollTo({ top: vertical === 'top' ? 0 : el.scrollTop + height })
  }
  const jumpLabel = vertical === 'top' ? tr('Revenir en haut de la grille') : tr('Lignes suivantes')
  const label = (index: number) => (page?.flipped ? 'S' + seasons[index] : 'E' + episodes[index])
  return (
    <div
      className={
        'heatFrame' + (orientation === 'seasons' ? ' transposed' : orientation ? '' : ' autoAxes')
      }
      style={
        {
          '--n': n,
          '--seasons': total,
          '--outside': outside === undefined ? undefined : outside + 'px',
          '--pitch': page ? page.pitch + 'px' : undefined,
        } as CSSProperties
      }
    >
      {/* Keep focus on the row control outside the scrolling surface. */}
      {vertical && (
        <button
          className="heatJump"
          type="button"
          onClick={moveRows}
          title={jumpLabel}
          aria-label={jumpLabel}
        >
          {vertical === 'top' ? <ChevronsUp /> : <ChevronsDown />}
        </button>
      )}
      <div
        className="heatViewport"
        ref={viewport}
        role="region"
        aria-label={tr('Notes sur dix par saison et épisode')}
        tabIndex={page || vertical ? 0 : undefined}
      >
        <div className="heat">
          <span className="heatCorner" aria-hidden="true" />
          {children}
        </div>
      </div>
      {page && (
        <div className="heatPager">
          <IconButton
            size="sm"
            label={tr('Colonnes précédentes')}
            onClick={() => moveColumns(-1)}
            disabled={page.first === 0}
          >
            <ChevronLeft />
          </IconButton>
          <span>
            {label(page.first)} – {label(page.last)}
            <span> / {page.flipped ? total : n}</span>
          </span>
          <IconButton
            size="sm"
            label={tr('Colonnes suivantes')}
            onClick={() => moveColumns(1)}
            disabled={page.last === (page.flipped ? total : n) - 1}
          >
            <ChevronRight />
          </IconButton>
        </div>
      )}
    </div>
  )
}
