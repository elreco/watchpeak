import { useLocale } from './Locale.tsx'
import { useState, useEffect } from 'react'
import {
  Film,
  Check,
  Copy,
  Download,
  RectangleHorizontal,
  RectangleVertical,
  Share2,
  RefreshCw,
  Link2,
} from 'lucide-react'
import type { Title } from '../shared/model.ts'
import { cardPath, scope } from '../shared/share.ts'
import { scoreDeadline } from '../shared/freshness.ts'
import { Button, Field, Loader, Segmented } from './ui/components.tsx'
import { ReelEditor } from './ReelEditor.tsx'

export function Share({ title }: { title: Title }) {
  const { tr, local, locale } = useLocale()

  const [format, setFormat] = useState(
    title.ratings.length || title.episodes.some((e) => Object.keys(e.scores).length)
      ? 'video'
      : 'landscape',
  )
  const [copy, setCopy] = useState<'ready' | 'copied' | 'manual'>('ready')
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [issue, setIssue] = useState(false)
  const [attempt, retry] = useState(0)
  const [image, setImage] = useState<{ url: string; file: File }>()
  const { query, source, season } = scope(new URLSearchParams(location.search), title)
  const url = location.origin + local('/titre/' + title.id + query)
  const params = new URLSearchParams(query)
  params.set('format', format)
  params.set('lang', locale)
  const path = cardPath(title.id) + '?' + params
  const filename = 'watchpeak-' + title.id + (season ? '-s' + season : '') + '-' + format + '.png'
  const deadline = scoreDeadline(title)
  useEffect(() => {
    setState('loading')
    setImage(undefined)
    setIssue(false)
    if (format === 'video') return
    const cancel = new AbortController()
    let blobUrl = ''
    async function load() {
      try {
        const res = await fetch(path, {
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(30000)]),
        })
        if (!res.ok || !res.headers.get('content-type')?.includes('image/png')) throw Error()
        const blob = await res.blob()
        if (cancel.signal.aborted) return
        blobUrl = URL.createObjectURL(blob)
        setImage({ url: blobUrl, file: new File([blob], filename, { type: 'image/png' }) })
      } catch {
        if (!cancel.signal.aborted) setState('error')
      }
    }
    void load()
    return () => {
      cancel.abort()
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [format, path, filename, attempt, title.fetchedAt, deadline])
  const native = typeof navigator.share === 'function'
  async function share() {
    setIssue(false)
    try {
      const files = image ? [image.file] : []
      await navigator.share({
        title: title.name + ' · Watch Peak',
        url,
        ...(files.length && navigator.canShare?.({ files }) ? { files } : {}),
      })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setIssue(true)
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
  return (
    <>
      <h2>
        {tr('Partager')} {title.name}
      </h2>
      <div className="shareOptions">
        <Segmented
          label={tr('Format de la carte')}
          value={format}
          onChange={setFormat}
          options={[
            ['video', 'Reel', Film],
            ['landscape', 'Paysage', RectangleHorizontal],
            ['story', 'Story', RectangleVertical],
          ]}
        />
        <small>{format !== 'landscape' ? '1080 × 1920' : '1200 × 630'}</small>
      </div>
      <ReelEditor title={title} query={query} active={format === 'video'} />
      {format !== 'video' && (
        <div className="sharePreview" data-format={format}>
          {state === 'loading' && <Loader label={tr('Création de la carte…')} />}
          {image && state !== 'error' && (
            <img
              className="shareImage"
              onLoad={() => setState('ready')}
              onError={() => setState('error')}
              src={image.url}
              alt={
                tr('Carte Watch Peak ·') +
                ' ' +
                [title.name, season ? tr('Saison') + ' ' + season : null, source]
                  .filter(Boolean)
                  .join(' · ')
              }
            />
          )}
          {state === 'error' && (
            <div role="alert">
              {tr('Carte indisponible. Le lien reste utilisable.')}
              <Button size="sm" onClick={() => retry((i) => i + 1)}>
                <RefreshCw />
                {tr('Réessayer')}
              </Button>
            </div>
          )}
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
        <Button aria-label={tr(copy === 'copied' ? 'Lien copié' : 'Copier le lien')} onClick={copyUrl}>
          {copy === 'copied' ? <Check /> : <Copy />}
          <span role="status">{copy === 'copied' ? tr('Lien copié') : tr('Copier le lien')}</span>
        </Button>
        {format !== 'video' && (
          <Button
            variant="primary"
            disabled={state !== 'ready'}
            onClick={() => {
              if (!image) return
              const a = document.createElement('a')
              a.href = image.url
              a.download = filename
              a.click()
            }}
          >
            <Download />
            {tr('Télécharger')}
          </Button>
        )}
        {native && format !== 'video' && (
          <Button aria-label={tr('Partager via l’appareil')} onClick={share}>
            <Share2 />
            {tr('Partager')}
          </Button>
        )}
        {title.episodes.length > 0 && (
          <a href={local('/espace')}>{tr('Fais voter ton audience sur cette série')} ↗</a>
        )}
      </div>
      {issue && (
        <p role="alert">
          {tr('Partage indisponible sur cet appareil. Tu peux enregistrer la carte ou copier le lien.')}
        </p>
      )}
    </>
  )
}
