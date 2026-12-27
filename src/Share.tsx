import { titlePath } from '../shared/pages.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarClock,
  AtSign,
  Film,
  Check,
  Copy,
  Download,
  RectangleHorizontal,
  RectangleVertical,
  Share2,
  RefreshCw,
  Layers,
  Link2,
  Type,
  X,
} from 'lucide-react'
import type { Title } from '../shared/model.ts'
import { allSources } from '../shared/analytics.ts'
import { shareSelection } from '../shared/shareData.ts'
import { useLocale } from './Locale.tsx'
import { Button, Choice, Field, Segmented } from './ui/components.tsx'
import { Source } from './ui/Source.tsx'
import { SharePreview, type ExportFile } from './SharePreview.tsx'
import { palettes, reelModel, type Palette, type Reel } from './reel.ts'
import { useShareArt } from './useShareArt.ts'
import './reel.css'

function download(file: File) {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export function Share({ title }: { title: Title }) {
  const { tr, local, locale } = useLocale()
  const [choice, setChoice] = useState<string>()
  const { query, season, source, options, selected, hints, fallback } = shareSelection(
    title,
    location.search,
    choice,
  )
  const url = location.origin + local(titlePath(title) + query)
  const [format, setFormat] = useState(() =>
    reelModel(title, query, locale).available ? 'video' : 'landscape',
  )
  const [copy, setCopy] = useState<'ready' | 'copied' | 'manual'>('ready')
  const [hook, caption] = useState('')
  const [author, sign] = useState('')
  const [theme, paint] = useState<Palette>('violet')
  const [duration, seconds] = useState(7)
  const [page, changePage] = useState(1)
  const [expanded, expand] = useState(false)
  const [output, save] = useState<ExportFile>()
  const [error, warn] = useState(false)
  const [percent, progress] = useState<number>()
  const pending = useRef<AbortController | null>(null)
  const video = format === 'video',
    vertical = format !== 'landscape'
  const { art, reload } = useShareArt(title.id)
  const busy = percent != null
  // Only a change to the visible data should restart a render, even when the clock ticks.
  const data = JSON.stringify({
    ...reelModel(
      title,
      video
        ? new URLSearchParams([...new URLSearchParams(query), ['layout', 'reel']]).toString()
        : query,
      locale,
      vertical,
      page,
    ),
    hook,
    author,
    theme,
    duration,
  })
  const model = useMemo(() => JSON.parse(data) as Reel, [data])
  const filename = [
    'watchpeak',
    title.id,
    season ? 's' + season : '',
    source?.toLowerCase().replaceAll(' ', '-'),
    model.grid.total > 1 ? 'p' + model.grid.index : '',
    format,
  ]
    .filter(Boolean)
    .join('-')
  const signature = filename + data
  const ready = output?.key === signature ? output.file : undefined
  const hasNative = typeof navigator.share === 'function'
  const nativeFile = !!ready && hasNative && navigator.canShare?.({ files: [ready] })
  const fail = useCallback(() => warn(true), [])
  useEffect(() => {
    warn(false)
    return () => pending.current?.abort()
  }, [signature])
  useEffect(() => {
    setCopy('ready')
  }, [url])
  useEffect(() => {
    if (copy !== 'copied') return
    const handle = setTimeout(() => setCopy('ready'), 2500)
    return () => clearTimeout(handle)
  }, [copy])

  async function create() {
    if (ready) return download(ready)
    if (!video || !art || pending.current || !model.available) return
    const job = new AbortController()
    pending.current = job
    warn(false)
    progress(0)
    try {
      const { exportVideo } = await import('./exportVideo.ts')
      const file = await exportVideo(model, art, filename, job.signal, progress)
      job.signal.throwIfAborted()
      save({ key: signature, file })
      download(file)
    } catch {
      if (!job.signal.aborted) warn(true)
    } finally {
      pending.current = null
      progress(undefined)
    }
  }
  async function share() {
    if (!nativeFile || !ready) return
    try {
      await navigator.share({ files: [ready] })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) warn(true)
    }
  }
  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url)
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }
  const missingArt = art && ((!art.banner && title.background) || (!art.poster && title.poster))
  const unavailable = (video || source === 'Watch Peak') && !model.available
  const picker = options.length > 1 && (
    <div className="field shareSource">
      <div className="shareSourceLabel">
        <span>{tr('Source des notes')}</span>
        <small role="status">
          {hints.get(selected)}
          {hints.has(allSources) && ' ' + tr('ép.')}
        </small>
      </div>
      <Choice
        label={tr('Source des notes')}
        value={selected}
        options={options}
        disabled={busy}
        onChange={setChoice}
        hint={(name) => hints.get(name) ?? ''}
        renderOption={(name) =>
          name === allSources ? (
            <span className="shareAll">
              <Layers aria-hidden="true" />
              {tr(name)}
            </span>
          ) : (
            <Source name={name} />
          )
        }
      />
      {fallback && (
        <small role="status">
          {tr('Le filtre demandé est indisponible. Les statistiques utilisent les filtres affichés.')}
        </small>
      )}
    </div>
  )
  return (
    <section className="shareStudio" data-format={format} data-zoom={expanded}>
      <h2>
        {tr('Partager')} <span>{title.name}</span>
      </h2>
      <a
        className="studioJump"
        href={local('/studio?title=' + title.id)}
        onClick={() => {
          try {
            sessionStorage.removeItem('wp.reel.resume')
            sessionStorage.setItem(
              'wp.reel.import',
              JSON.stringify({
                titleId: title.id,
                source: source || '',
                season: season || 0,
                flipped: new URLSearchParams(query).get('axes') === 'seasons',
                theme,
                author,
                hook,
                duration,
                page,
              }),
            )
          } catch {}
        }}
      >
        <CalendarClock size={17} />
        {tr('Programmer dans le studio')}
      </a>
      <div className="shareOptions" inert={busy}>
        <Segmented
          label={tr('Format de la carte')}
          value={format}
          onChange={(v) => {
            if (!busy) {
              setFormat(v)
              expand(false)
            }
          }}
          options={[
            ['video', 'Vidéo', Film],
            ['portrait', 'Portrait', RectangleVertical],
            ['landscape', 'Paysage', RectangleHorizontal],
          ]}
        />
        <small>
          {video
            ? 'TikTok · YouTube Shorts · Instagram Reels'
            : vertical
              ? 'PNG · 9:16'
              : 'PNG · 1.91:1'}
        </small>
      </div>
      {unavailable ? (
        <>
          {picker}
          <p role="status">
            {tr(
              video
                ? 'La vidéo sera disponible dès qu’une note sera publiée.'
                : 'Aucune note pour ce titre',
            )}
          </p>
        </>
      ) : (
        <div className="exportWorkspace">
          <SharePreview
            model={model}
            art={art}
            format={format}
            busy={busy}
            expanded={expanded}
            expand={() => expand((v) => !v)}
            changePage={changePage}
            save={save}
            signature={signature}
            filename={filename}
            fail={fail}
          />
          <div className="exportControls">
            {picker}
            <div className="personalFields">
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
            </div>
            <div className="exportChoices">
              <div role="group" aria-label={tr('Palette')} className="palette">
                <span>{tr('Palette')}</span>
                {(['violet', 'lagoon', 'rose'] as const).map((id, i) => (
                  <button
                    type="button"
                    key={id}
                    disabled={busy}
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
              {video && (
                <fieldset disabled={busy}>
                  <legend>{tr('Durée')}</legend>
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
              )}
            </div>
            {video && (
              <small>{tr('Créée sur ton appareil, sans son. Ajoute ta musique dans ton appli.')}</small>
            )}
            {missingArt && (
              <Button
                size="sm"
                onClick={() => {
                  save(undefined)
                  reload()
                }}
                disabled={busy}
              >
                <RefreshCw />
                {tr('Réessayer les visuels')}
              </Button>
            )}
            <div className="exportActions">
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
                <Button variant="primary" disabled={!art || (!video && !ready)} onClick={create}>
                  <Download />
                  {video && !ready
                    ? tr('Télécharger la vidéo')
                    : tr('Télécharger') + ' · ' + (ready?.type.split('/')[1].toUpperCase() ?? 'PNG')}
                </Button>
              )}
              {nativeFile && !busy && (
                <Button aria-label={tr('Partager via l’appareil')} onClick={share}>
                  <Share2 />
                  {tr(video ? 'Partager la vidéo' : 'Partager')}
                </Button>
              )}
            </div>
            {error && (
              <p role="alert">
                {tr(
                  video
                    ? 'Vidéo indisponible sur cet appareil. Essaie le format Portrait ou un autre navigateur.'
                    : 'Carte indisponible. Le lien reste utilisable.',
                )}
              </p>
            )}
          </div>
        </div>
      )}
      {copy === 'manual' && (
        <Field
          icon={Link2}
          readOnly
          label={tr('Lien à copier')}
          value={url}
          onFocus={(e) => e.target.select()}
          autoFocus
        />
      )}
      <div className="actions shareButtons">
        <Button
          aria-label={tr(copy === 'copied' ? 'Lien copié' : 'Copier le lien')}
          size="sm"
          onClick={copyUrl}
        >
          {copy === 'copied' ? <Check /> : <Copy />}
          <span role="status">{copy === 'copied' ? tr('Lien copié') : tr('Copier le lien')}</span>
        </Button>
        {!!title.episodes.length && (
          <a href={local('/workspace')}>{tr('Fais voter ton audience sur cette série')} ↗</a>
        )}
      </div>
    </section>
  )
}
