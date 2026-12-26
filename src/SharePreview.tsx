import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Maximize2, Minimize2, ChevronLeft, ChevronRight } from 'lucide-react'
import { scoreText } from '../shared/model.ts'
import { useLocale } from './Locale.tsx'
import { IconButton, Loader } from './ui/components.tsx'
import { drawReel, type Reel, type VideoArt } from './reel.ts'

export type ExportFile = { key: string; file: File }
export function SharePreview({
  model,
  art,
  format,
  busy,
  expanded,
  expand,
  changePage,
  canPage = true,
  save,
  signature,
  filename,
  fail,
}: {
  model: Reel
  art?: VideoArt
  format: string
  busy: boolean
  expanded: boolean
  expand: () => void
  changePage: (index: number) => void
  canPage?: boolean
  save: (result: ExportFile) => void
  signature: string
  filename: string
  fail: () => void
}) {
  const { tr } = useLocale()
  const ref = useRef<HTMLCanvasElement>(null)
  const [painted, setPainted] = useState<boolean>()
  const [playing, play] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const elapsed = useRef(0)
  const video = format === 'video'
  const vertical = format !== 'landscape'
  const { index, total } = model.grid
  useEffect(() => {
    if (!art) return
    const canvas = ref.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!ctx || !canvas) {
      fail()
      return
    }
    let raf = 0,
      timer = 0,
      dead = false
    let first = true
    const paint = (time: number) => {
      drawReel(ctx, model, time, art, vertical)
      if (first) {
        first = false
        setPainted(vertical)
      }
    }
    async function run() {
      await document.fonts.ready
      if (dead) return
      if (!video) {
        paint(3)
        timer = window.setTimeout(() => {
          canvas!.toBlob((blob) => {
            if (dead) return
            if (!blob) {
              fail()
              return
            }
            save({ key: signature, file: new File([blob], filename + '.png', { type: 'image/png' }) })
          }, 'image/png')
        }, 130)
        return
      }
      if (!playing || busy) {
        paint(busy ? 3 : elapsed.current || 3)
        return
      }
      let last = 0,
        held = false
      function tick(stamp: number) {
        if (dead) return
        if (stamp - last >= 32) {
          if (last)
            elapsed.current = (elapsed.current + Math.min(stamp - last, 120) / 1000) % model.duration
          last = stamp
          const t = elapsed.current
          if (t < 2 || !held) paint(t)
          held = t >= 2
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    void run().catch(fail)
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      clearTimeout(timer)
    }
  }, [model, art, signature, filename, video, vertical, playing, busy, save, fail])
  return (
    <div className="exportPreview">
      <div className="previewScreen">
        {painted !== vertical && <Loader label={tr('Création de la carte…')} />}
        <canvas
          ref={ref}
          style={{ visibility: painted === vertical ? 'visible' : 'hidden' }}
          width={vertical ? 1080 : 1200}
          height={vertical ? 1920 : 630}
          role="img"
          aria-label={[
            model.title,
            model.caption,
            ...(model.source ? [tr(model.source)] : []),
            model.label,
            model.percent ?? (model.score == null ? model.none : scoreText(model.score)),
            model.count,
          ].join(' · ')}
        />
      </div>
      <div className="previewTools">
        {video && (
          <IconButton
            variant="ghost"
            size="sm"
            label={tr(playing ? 'Pause' : 'Lecture')}
            disabled={busy || !art}
            onClick={() => play((v) => !v)}
          >
            {playing ? <Pause /> : <Play />}
          </IconButton>
        )}
        {total > 1 && canPage ? (
          <div className="exportPages">
            <IconButton
              label={tr('Extrait précédent')}
              variant="ghost"
              size="sm"
              disabled={busy || index === 1}
              onClick={() => changePage(index - 1)}
            >
              <ChevronLeft />
            </IconButton>
            <span role="status">
              {tr('Extrait')} {index}/{total}
            </span>
            <IconButton
              label={tr('Extrait suivant')}
              variant="ghost"
              size="sm"
              disabled={busy || index === total}
              onClick={() => changePage(index + 1)}
            >
              <ChevronRight />
            </IconButton>
          </div>
        ) : (
          <span>{vertical ? '1080 × 1920' : '1200 × 630'}</span>
        )}
        <IconButton
          label={tr(expanded ? 'Réduire' : 'Agrandir')}
          variant="ghost"
          size="sm"
          onClick={expand}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </IconButton>
      </div>
    </div>
  )
}
