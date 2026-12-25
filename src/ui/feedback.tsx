import { useLocale } from '../Locale.tsx'
import { useState, type ReactNode } from 'react'
import {
  Bookmark,
  KeyRound,
  Search,
  ImageOff,
  CloudOff,
  Star,
  MailCheck,
  ChartNoAxesColumn,
  Film,
} from 'lucide-react'
import { Loader, useDelayedFeedback } from './components.tsx'

const symbols = {
  saved: Bookmark,
  key: KeyRound,
  search: Search,
  offline: CloudOff,
  votes: Star,
  sent: MailCheck,
  rank: ChartNoAxesColumn,
  film: Film,
}
export function EmptyState({
  kind,
  title,
  children,
  actions,
  compact = false,
}: {
  kind: keyof typeof symbols
  title: string
  children: ReactNode
  actions?: ReactNode
  compact?: boolean
}) {
  const Icon = symbols[kind]
  return (
    <div className={'emptyState' + (compact ? ' compact' : '')} data-kind={kind}>
      <div className="emptyArt" aria-hidden="true">
        <svg viewBox="0 0 160 108" fill="none">
          <g stroke="var(--edge)" fill="var(--raised)">
            <rect x="34" y="24" width="48" height="66" rx="8" transform="rotate(-17 58 57)" />
            <rect x="78" y="24" width="48" height="66" rx="8" transform="rotate(17 102 57)" />
            <rect x="52" y="15" rx="9" width="56" height="76" fill="var(--secondary)" />
          </g>
          <path stroke="var(--quiet)" strokeWidth="2" strokeLinecap="round" d="M66 77h28" />
          <path
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.8"
            d="M22 16h10m100 55h6M119 10l-2 5M20 78l-4 3"
          />
        </svg>
        <Icon />
      </div>
      <div role={kind === 'offline' ? 'alert' : 'status'}>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  )
}

export function Artwork({
  src,
  fallback,
  priority = false,
}: {
  src?: string
  fallback?: string
  priority?: boolean
}) {
  const [result, setResult] = useState<{ src: string; ok: boolean }>()
  const done = !!src && result?.src === src
  if (!src || (done && !result?.ok)) {
    if (fallback && fallback !== src) return <Artwork src={fallback} priority={priority} />
    return (
      <span className="artwork missing" aria-hidden="true">
        <ImageOff />
      </span>
    )
  }
  return (
    <span className={'artwork' + (result?.ok ? '' : ' skeleton')} aria-hidden="true">
      {/* Keep the same img while a higher-resolution source decodes. */}
      <img
        ref={(node) => {
          if (node?.complete && !done) setResult({ src, ok: node.naturalWidth > 0 })
        }}
        src={src}
        alt=""
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={() => setResult({ src, ok: true })}
        onError={() => setResult({ src, ok: false })}
      />
    </span>
  )
}

function Bars() {
  return (
    <span className="bars">
      <i className="skeleton" />
      <i className="skeleton" />
    </span>
  )
}
export function PanelLoading({ label }: { label: string }) {
  const visible = useDelayedFeedback()
  return (
    <div className="panelLoading loadingFrame" data-visible={visible}>
      <Loader label={label} />
      <Bars />
    </div>
  )
}
export function RankingRows({ count, compact = false }: { count: number; compact?: boolean }) {
  const visible = useDelayedFeedback()
  const Row = compact ? 'li' : 'div'
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Row key={i} className="rankGhost loadingFrame" aria-hidden="true" data-visible={visible}>
          <i className="skeleton" />
          <span className="artwork skeleton" />
          <Bars />
          <i className="skeleton" />
        </Row>
      ))}
    </>
  )
}
export function CollectionLoading({
  rows = false,
  search = false,
  games = false,
}: {
  rows?: boolean
  search?: boolean
  games?: boolean
}) {
  const { tr } = useLocale()
  const visible = useDelayedFeedback()

  return (
    <div className="collectionLoading loadingFrame" data-visible={visible}>
      <Loader
        label={
          search
            ? tr('Recherche en cours…')
            : rows
              ? tr('Chargement du classement…')
              : tr('Chargement des titres…')
        }
      />
      <div
        aria-busy="true"
        aria-hidden="true"
        className={rows ? 'ghostRows' : 'shelf' + (games ? ' games' : '')}
      >
        {Array.from({ length: rows ? 4 : games ? 3 : 6 }, (_, i) => (
          <div key={i}>
            <span className="skeleton artwork" />
            <Bars />
          </div>
        ))}
      </div>
    </div>
  )
}
export function TitleLoading({ series = true }: { series?: boolean }) {
  const { tr } = useLocale()
  const visible = useDelayedFeedback()

  return (
    <div className="wrap titlePage titleLoading loadingFrame" data-visible={visible}>
      <div className="skeleton ghostPoster rail" />
      <div className="panel ghostHero">
        <div>
          <div className="skeleton ghostTitle" />
          <Bars />
          <Loader label={tr('Chargement des notes…')} />
          <div className="actions" aria-hidden="true">
            <i className="skeleton" />
            <i className="skeleton" />
            <i className="skeleton" />
          </div>
        </div>
      </div>
      <div className="panel" aria-busy="true" aria-hidden="true">
        <div className="tools">
          <i className="skeleton" />
          <i className="skeleton" />
        </div>
        <div className={series ? 'ghostHeat' : 'ghostStats'}>
          {Array.from({ length: series ? 80 : 3 }, (_, i) => (
            <i className={series ? 'skeleton ratingTile' : 'skeleton'} key={i} />
          ))}
        </div>
      </div>
    </div>
  )
}
