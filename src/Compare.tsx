import { useState, useEffect } from 'react'
import { ArrowLeftRight, ArrowUpRight, Copy, Check, Search, RefreshCw } from 'lucide-react'
import { useLocale } from './Locale.tsx'
import { localTitle } from '../shared/locale.ts'
import {
  aggregate,
  mergeCommunity,
  scoreText,
  singular,
  type Community,
  type Title,
  type Rating,
} from '../shared/model.ts'
import { duelPath, comparisonIds, sourceRows } from '../shared/compare.ts'
import { titlePath } from '../shared/pages.ts'
import { Finder } from './Catalog.tsx'
import { Source } from './ui/Source.tsx'
import { VoteCount } from './ui/VoteCount.tsx'
import { Artwork, EmptyState } from './ui/feedback.tsx'
import { comparisonSlots } from './loading.ts'
import { Button, Field, Modal } from './ui/components.tsx'
import { useClock } from './useClock.ts'
import { useResource, useTitle } from './useResource.ts'
import { currentTitle, refreshMs } from '../shared/freshness.ts'
import { analyze, points, code } from '../shared/analytics.ts'
import './compare.css'

function Bar({ rating, detailed }: { rating?: Rating; detailed: boolean }) {
  return (
    <span className="duelBar">
      <b>
        {rating ? (rating.positive ? rating.raw : scoreText(rating.value)) : '—'}
        {detailed && <VoteCount rating={rating} icon compact />}
      </b>
      <span>{rating && <i style={{ width: Math.min(100, rating.value * 10) + '%' }} />}</span>
    </span>
  )
}

export function DuelChart({
  a,
  b,
  pending,
  detailed = false,
}: {
  a?: Title
  b?: Title
  pending?: boolean
  detailed?: boolean
}) {
  const { tr, local } = useLocale()
  const rows = a && b ? sourceRows(a, b) : []
  if (a && b && !rows.some((r) => r.name === 'Watch Peak'))
    rows.unshift({ name: 'Watch Peak', key: 'Watch Peak/10', left: undefined, right: undefined })
  return (
    <div className="duelChart" aria-busy={!!pending}>
      <h3>{tr('Les notes par plateforme')}</h3>
      {rows.map((r) => (
        <div className="duelRow" key={r.key} data-community={r.name === 'Watch Peak'}>
          <Bar detailed={detailed} rating={r.left} />
          <Source name={r.name} />
          <Bar detailed={detailed} rating={r.right} />
        </div>
      ))}
      {pending && (
        <span role="status" className="sr-only">
          {tr('Chargement…')}
        </span>
      )}
      {pending &&
        Array.from({ length: 4 - rows.length }, (_, i) => (
          <div className="duelRow duelGhost" aria-hidden="true" key={i}>
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        ))}
      {!rows.some((r) => r.left || r.right) && !pending && <p>{tr('Aucune note pour ce titre')}</p>}
      <small>
        {tr('Notes sur 10 et pourcentages d’avis positifs. Un tiret indique une valeur indisponible.')}{' '}
        <a href={local('/methodology')}>{tr('Voir la méthode')}</a>
      </small>
    </div>
  )
}
function useSide(id: string, now: number, selection: Title[]) {
  const { locale } = useLocale()
  const result = useTitle(id)
  const votes = useResource<Community[]>(result.data ? '/ui/votes/' + id : '', { interval: refreshMs })
  const seed = selection.find((t) => t.id === id)
  // The catalogue preview can be newer but lacks episodes. Prefer the
  // complete detail response as soon as it arrives.
  const data = result.data ?? seed
  const fresh = data && localTitle(currentTitle(data, now), locale)
  const title = !result.data ? fresh : fresh && mergeCommunity(fresh, votes.data ?? [])
  return { ...result, title }
}
function EpisodeDuel({ a, b }: { a: Title; b: Title }) {
  const { tr } = useLocale()
  const stats = [a, b].map((t) => analyze(points(t.episodes)))
  if (!stats.some((s) => s.rated.length)) return null
  const [x, y] = stats
  const top = (s: typeof x) => s.rated.reduce((best, p) => (p.v > best.v ? p : best), s.rated[0])
  const describe = (s: typeof x) => (s.rated.length ? code(top(s)) + ' · ' + scoreText(top(s).v) : '—')
  const rows = [
    ['Épisodes notés', x.rated.length || '—', y.rated.length || '—'],
    ['Moyenne des épisodes', scoreText(x.avg), scoreText(y.avg)],
    ['Médiane', scoreText(x.median), scoreText(y.median)],
    ['Écart-type', x.deviation?.toFixed(2) ?? '—', y.deviation?.toFixed(2) ?? '—'],
    ['Meilleur épisode', describe(x), describe(y)],
  ]
  const seasons = Array.from(new Set(stats.flatMap((s) => s.seasons.map((p) => p.s)))).sort(
    (a, b) => Number(a) - Number(b),
  )
  return (
    <section className="episodeDuel">
      <h2>{tr('Comparatif des saisons')}</h2>
      {rows.map(([label, left, right]) => (
        <div className="compareLine" key={label}>
          <b>{left}</b>
          <span>{tr(String(label))}</span>
          <b>{right}</b>
        </div>
      ))}
      {seasons.length > 1 && (
        <div className="duelSeasons">
          {seasons.map((season) => (
            <div className="duelRow" key={season}>
              {stats
                .map((s, i) => {
                  const avg = s.seasons.find((v) => v.s === season)?.avg
                  return (
                    <span key={i} className="duelBar">
                      <b>{scoreText(avg)}</b>
                      <span>{avg != null && <i style={{ width: avg * 10 + '%' }} />}</span>
                    </span>
                  )
                })
                .flatMap((bar, i) =>
                  i === 1
                    ? [
                        <span className="seasonLabel" key="s">
                          {tr('Saison')} {season}
                        </span>,
                        bar,
                      ]
                    : [bar],
                )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
export function Compare({ selection, query }: { selection: Title[]; query: string }) {
  const { tr, local } = useLocale()
  const now = useClock()
  const [{ slots, reversed }, choose] = useState(() =>
    comparisonSlots(comparisonIds(new URLSearchParams(query))),
  )
  const [x, y] = slots
  const [a, b] = reversed ? [y, x] : [x, y]
  const [side, pick] = useState<0 | 1 | null>(null)
  const [copy, setCopy] = useState<'ready' | 'ok' | 'manual'>('ready')
  // The requests follow the titles, independently of their position on screen.
  const first = useSide(x, now, selection)
  const second = useSide(y, now, selection)
  const [left, right] = reversed ? [second, first] : [first, second]
  const path = local(duelPath(a, b))
  const change = (x: string, y: string) => {
    if (x === y) return
    choose((prev) => comparisonSlots([x, y], prev.slots))
    setCopy('ready')
    pick(null)
    history.pushState(null, '', local(duelPath(x, y)))
  }
  useEffect(() => {
    const back = () => {
      const pair = comparisonIds(new URLSearchParams(location.search))
      choose((prev) => comparisonSlots(pair, prev.slots))
      pick(null)
      setCopy('ready')
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    if (copy === 'ok') {
      const timer = setTimeout(() => setCopy('ready'), 2200)
      return () => clearTimeout(timer)
    }
  }, [copy])
  const sides = [left, right] as const
  return (
    <main className="wrap comparePage">
      <div className="duelHead">
        <div>
          <h1>{tr('Comparer deux titres')}</h1>
          <p>{tr('Compare les notes des séries, films, jeux et animés, plateforme par plateforme.')}</p>
        </div>
        <div className="actions">
          <Button onClick={() => change(b, a)}>
            <ArrowLeftRight />
            {tr('Inverser')}
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + path)
                setCopy('ok')
              } catch {
                setCopy('manual')
              }
            }}
          >
            {copy === 'ok' ? <Check /> : <Copy />}
            {tr(copy === 'ok' ? 'Lien copié' : 'Copier le lien')}
          </Button>
        </div>
      </div>
      {copy === 'manual' && (
        <Field
          value={location.origin + path}
          readOnly
          label={tr('Lien à copier')}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="comparePair">
        {sides.map(({ title: item, loading, error, retry }, i) => {
          const title = item?.cached && loading ? undefined : item
          const score = title ? aggregate(title.ratings) : null
          const positive = title?.ratings.find((r) => r.positive)
          return (
            <section className="compareTile" key={i ? b : a}>
              <div className="duelBackdrop">
                {item && <Artwork src={item.background || item.poster} />}
                <div>
                  {item && (
                    <small>
                      {tr(singular[item.kind])} · {item.year}
                    </small>
                  )}
                  {item && (
                    <h2>
                      <a href={local(titlePath(item))}>
                        {item.name} <ArrowUpRight />
                      </a>
                    </h2>
                  )}
                  {title && (
                    <div className="compareTotal">
                      <strong>{score == null && positive ? positive.raw : scoreText(score)}</strong>
                      <small>
                        {score == null && positive ? positive.source : tr('Score global') + ' /10'}
                      </small>
                    </div>
                  )}
                  {!title && loading && (
                    <div className="compareSkeleton" aria-hidden="true">
                      {!item && <span className="skeleton" />}
                      <span className="skeleton" />
                    </div>
                  )}
                  {error && !loading && (
                    <Button size="sm" onClick={retry}>
                      <RefreshCw />
                      {tr('Réessayer')}
                    </Button>
                  )}
                </div>
              </div>
              <Button onClick={() => pick(i === 0 ? 0 : 1)}>
                <Search />
                {tr(i ? 'Deuxième titre' : 'Premier titre')}
              </Button>
            </section>
          )
        })}
      </div>
      {(left.error && (!left.title || left.title.cached)) ||
      (right.error && (!right.title || right.title.cached)) ? (
        <EmptyState kind="offline" title={tr('Fiche indisponible')}>
          {tr('Choisis un autre titre pour comparer.')}
        </EmptyState>
      ) : (
        <div className="comparePanels">
          <DuelChart detailed a={left.title} b={right.title} pending={left.loading || right.loading} />
          {left.title && right.title && <EpisodeDuel a={left.title} b={right.title} />}
        </div>
      )}
      {side !== null && (
        <Modal close={() => pick(null)} label={tr('Rechercher')}>
          <Finder
            selection={selection}
            pending={false}
            exclude={side ? a : b}
            onPick={(card) => (side ? change(a, card.id) : change(card.id, b))}
          />
        </Modal>
      )}
    </main>
  )
}
