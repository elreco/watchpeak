import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Download, AtSign, Type, Share2, Check, X } from 'lucide-react'
import type { Title } from '../shared/model.ts'
import { useLocale } from './Locale.tsx'
import { Button, Field, Segmented } from './ui/components.tsx'
import { drawReel, palettes, reelModel, type Palette, type Reel } from './reel.ts'
import './reel.css'

function Preview({ model, busy }: { model: Reel; busy: boolean }) {
  const { tr } = useLocale()
  const ref = useRef<HTMLCanvasElement>(null)
  const [playing, play] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const elapsed = useRef(0)
  const key = JSON.stringify(model)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d', { alpha: false })
    if (!ctx) return
    const scene = JSON.parse(key) as Reel
    if (!playing || busy) {
      drawReel(ctx, scene, elapsed.current || scene.duration - 0.05)
      return
    }
    let raf = 0,
      last = 0
    const tick = (stamp: number) => {
      if (stamp - last > 40) {
        if (last)
          elapsed.current = (elapsed.current + Math.min(stamp - last, 120) / 1000) % scene.duration
        last = stamp
        drawReel(ctx, scene, elapsed.current)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [key, playing, busy])
  return (
    <div className="previewFilm">
      <canvas
        ref={ref}
        width={432}
        height={768}
        role="img"
        aria-label={
          model.title +
          ' · ' +
          model.label +
          ' · ' +
          (model.percent ?? model.score?.toFixed(1) ?? model.none)
        }
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => play((v) => !v)}
        aria-label={tr(playing ? 'Pause' : 'Lecture')}
      >
        {playing ? <Pause /> : <Play />}
      </button>
    </div>
  )
}
function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
export function ReelEditor({ title, query, active }: { title: Title; query: string; active: boolean }) {
  const { tr, locale } = useLocale()
  const [hook, caption] = useState('')
  const [author, sign] = useState('')
  const [theme, paint] = useState<Palette>('violet')
  const [duration, seconds] = useState(7)
  const [file, save] = useState<{ key: string; file: File }>()
  const [error, warn] = useState(false)
  const [percent, progress] = useState<number>()
  const pending = useRef<AbortController | null>(null)
  const model = { ...reelModel(title, query, locale), hook, author, theme, duration }
  const key = JSON.stringify(model)
  const ready = file?.key === key ? file.file : null
  const busy = percent != null
  useEffect(
    () => () => {
      pending.current?.abort()
    },
    [key, active],
  )
  async function create() {
    if (ready) return download(ready)
    if (pending.current) return
    const job = new AbortController()
    pending.current = job
    warn(false)
    progress(0)
    try {
      const { exportVideo } = await import('./exportVideo.ts')
      const video = await exportVideo(model, 'watchpeak-' + title.id + '-reel', job.signal, progress)
      job.signal.throwIfAborted()
      save({ key, file: video })
      download(video)
    } catch {
      if (!job.signal.aborted) warn(true)
    } finally {
      pending.current = null
      progress(undefined)
    }
  }
  if (!active) return null
  if (!model.available)
    return <p role="status">{tr('La vidéo sera disponible dès qu’une note sera publiée.')}</p>
  return (
    <div className="reelEditor">
      <Preview model={model} busy={busy} />
      <div className="reelControls">
        <div>
          <h3>{tr('Vidéo verticale')}</h3>
          <small>TikTok · Shorts · Reels</small>
        </div>
        <Field
          label={tr('Accroche')}
          icon={Type}
          maxLength={38}
          placeholder={tr('Tu lui mets combien ?')}
          value={hook}
          disabled={busy}
          onChange={(e) => caption(e.target.value)}
        />
        <Field
          label={tr('Ton pseudo')}
          icon={AtSign}
          autoComplete="off"
          maxLength={22}
          placeholder="watchpeak"
          value={author}
          disabled={busy}
          onChange={(e) => sign(e.target.value.replace(/^@+/, ''))}
        />
        <fieldset disabled={busy}>
          <div role="group" aria-label={tr('Palette')} className="palette">
            {(['violet', 'lagoon', 'rose'] as const).map((id, i) => (
              <button
                type="button"
                key={id}
                onClick={() => paint(id)}
                aria-pressed={theme === id}
                title={tr(['Violet', 'Lagon', 'Rose'][i])}
                aria-label={tr(['Violet', 'Lagon', 'Rose'][i])}
                style={{ background: palettes[id][0] }}
              >
                {theme === id && <Check />}
              </button>
            ))}
          </div>
          <Segmented
            value={String(duration)}
            options={[
              ['5', '5 s'],
              ['7', '7 s'],
              ['10', '10 s'],
            ]}
            onChange={(value) => seconds(Number(value))}
            label={tr('Durée')}
          />
        </fieldset>
        <small>{tr('Créée sur ton appareil, sans son. Ajoute ta musique dans ton appli.')}</small>
        {busy ? (
          <div className="reelProgress">
            <label role="status">
              {tr('Création de la vidéo…')} {percent} % <progress max={100} value={percent} />
            </label>
            <Button onClick={() => pending.current?.abort()} aria-label={tr('Annuler')}>
              <X />
            </Button>
          </div>
        ) : (
          <Button variant="primary" onClick={create}>
            <Download />
            {ready
              ? tr('Télécharger') + ' · ' + ready.type.slice(6).toUpperCase()
              : tr('Télécharger la vidéo')}
          </Button>
        )}
        {ready && navigator.canShare?.({ files: [ready] }) && (
          <Button
            onClick={async () => {
              try {
                await navigator.share({ files: [ready] })
              } catch (e) {
                if (!(e instanceof DOMException && e.name === 'AbortError')) warn(true)
              }
            }}
          >
            <Share2 />
            {tr('Partager la vidéo')}
          </Button>
        )}
        {error && (
          <p role="alert">
            {tr('Vidéo indisponible sur cet appareil. Essaie le format Story ou un autre navigateur.')}
          </p>
        )}
      </div>
    </div>
  )
}
