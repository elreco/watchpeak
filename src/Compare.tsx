import { useState, useEffect, useRef, type ReactNode, type CSSProperties } from 'react'
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ListFilter,
  ChartNoAxesColumn,
  Check,
  ChevronLeft,
  ChevronRight,
  Grid2X2,
  Link2,
  Plus,
  RefreshCw,
  Replace,
  Trophy,
  X,
} from 'lucide-react'
import { useLocale } from './Locale.tsx'
import { localTitle } from '../shared/locale.ts'
import {
  communityName,
  type Card,
  mergeCommunity,
  scoreText,
  singular,
  type Community,
  type Title,
  type Rating,
} from '../shared/model.ts'
import {
  comparisonPath,
  comparisonState,
  comparisonLimit,
  orderByRating,
  supportsSeasons,
  comparisonRows,
  leadingIndex,
  columnAverage,
  sourceRows,
  type ComparisonRow,
  type ComparisonState,
} from '../shared/compare.ts'
import { audienceSources } from '../shared/audience.ts'
import { titlePath } from '../shared/pages.ts'
import { Finder } from './Catalog.tsx'
import { Source } from './ui/Source.tsx'
import { VoteCount } from './ui/VoteCount.tsx'
import { Artwork, EmptyState } from './ui/feedback.tsx'
import { comparisonSlots } from './loading.ts'
import { scale } from './ui/scale.ts'
import { useRail } from './ui/useRail.ts'
import { Button, Choice, Field, IconButton, Modal, Segmented } from './ui/components.tsx'
import { useClock } from './useClock.ts'
import { useResource, useTitle } from './useResource.ts'
import { currentTitle, refreshMs } from '../shared/freshness.ts'
import { analyze, points, code, allSources } from '../shared/analytics.ts'
import './compare.css'

function Bar({ rating }: { rating?: Rating }) {
  return (
    <span className="duelBar">
      <b>{rating ? (rating.positive ? rating.raw : scoreText(rating.value)) : '—'}</b>
      <span>{rating && <i style={{ width: Math.min(100, rating.value * 10) + '%' }} />}</span>
    </span>
  )
}

export function DuelChart({ a, b, pending }: { a?: Title; b?: Title; pending?: boolean }) {
  const { tr, local } = useLocale()
  const rows = a && b ? sourceRows(a, b) : []
  if (a && b && !rows.some((r) => r.name === 'Watch Peak'))
    rows.unshift({ name: 'Watch Peak', key: 'Watch Peak/10', left: undefined, right: undefined })
  return (
    <div className="duelChart" aria-busy={!!pending}>
      <h3>{tr('Les notes par plateforme')}</h3>
      {rows.map((r) => (
        <div className="duelRow" key={r.key} data-community={r.name === 'Watch Peak'}>
          <Bar rating={r.left} />
          <Source name={r.name} />
          <Bar rating={r.right} />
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
function useColumn(id: string = '', now: number, selection: Title[]) {
  const { locale } = useLocale()
  const result = useTitle(id)
  const votes = useResource<Community[]>(id ? '/ui/votes/' + id : '', { interval: refreshMs })
  const raw = result.data ?? selection.find((t) => t.id === id)
  const fresh = raw && localTitle(currentTitle(raw, now), locale)
  const title = fresh && votes.data ? mergeCommunity(fresh, votes.data) : fresh
  return {
    id,
    title,
    loading: result.loading && (!title || title.cached),
    loadingDetail: result.loading,
    waiting: result.loading || votes.loading,
    error: result.error && !result.data,
    retry: result.retry,
  }
}

function useColumns(ids: string[], slots: string[], selection: Title[]) {
  const now = useClock()
  // Five stable hook positions. An unused slot requests nothing.
  const data = [
    useColumn(slots[0], now, selection),
    useColumn(slots[1], now, selection),
    useColumn(slots[2], now, selection),
    useColumn(slots[3], now, selection),
    useColumn(slots[4], now, selection),
  ]
  return ids.map((id) => data[slots.indexOf(id)])
}
type Column = ReturnType<typeof useColumn> & { card?: Card; score: number | null; positive?: Rating }

function TitleCard({
  column,
  replace,
  remove,
  scoreLabel,
  episodeAverage,
}: {
  column: Column
  replace: () => void
  remove?: () => void
  scoreLabel: string
  episodeAverage: boolean
}) {
  const { tr, local } = useLocale()
  const { card, title, score, loading, error, retry, id } = column
  const name = card?.name ?? id
  const { positive } = column
  const value = positive?.raw ?? scoreText(score)
  const label = positive?.source ?? tr(scoreLabel)
  const cover = title?.background || card?.poster
  return (
    <article className="matchCard" aria-busy={loading}>
      {cover && <Artwork src={cover} fallback={card?.poster} priority />}
      <div className="matchTools">
        <IconButton size="sm" label={tr('Remplacer') + ' · ' + name} onClick={replace}>
          <Replace />
        </IconButton>
        {remove && (
          <IconButton size="sm" label={tr('Retirer') + ' · ' + name} onClick={remove}>
            <X />
          </IconButton>
        )}
      </div>
      <div className="matchCaption">
        <div>
          {card ? (
            <>
              <small>
                {episodeAverage && score !== null
                  ? label
                  : [tr(singular[card.kind]), card.year].filter(Boolean).join(' · ')}
              </small>
              <h2>
                <a href={local(titlePath(card))} title={card.name}>
                  {card.name}
                  <ArrowUpRight aria-hidden size={16} />
                </a>
              </h2>
            </>
          ) : error ? (
            <small>{tr('Fiche indisponible')}</small>
          ) : (
            <span className="skeleton matchNameLoading" />
          )}
        </div>
        {error ? (
          <IconButton size="sm" label={tr('Réessayer') + ' · ' + name} onClick={retry}>
            <RefreshCw />
          </IconButton>
        ) : loading ? (
          <span className="skeleton matchScore" />
        ) : (
          <span
            className="matchScore"
            title={label}
            aria-label={label + ' · ' + value}
            data-percent={!!positive}
            style={{ color: positive ? 'var(--text)' : scale(score).label }}
          >
            {value}
          </span>
        )}
      </div>
    </article>
  )
}

function TableHead({ columns, label }: { columns: Column[]; label: string }) {
  const { local } = useLocale()
  return (
    <div role="row" className="matrixLine matrixHead">
      <div role="columnheader">{label}</div>
      {columns.map(({ id, card }) => (
        <div role="columnheader" key={id}>
          {card ? (
            <a href={local(titlePath(card))} title={card.name}>
              <Artwork src={card.poster} />
              <span>{card.name}</span>
            </a>
          ) : (
            <span>{id}</span>
          )}
        </div>
      ))}
    </div>
  )
}

function MatrixRow({
  label,
  children,
  community = false,
}: {
  label: ReactNode
  children: ReactNode
  community?: boolean
}) {
  return (
    <div role="row" className="matrixLine matrixRow" data-community={community}>
      <div role="rowheader">{label}</div>
      {children}
    </div>
  )
}

function RatingsTable({
  columns,
  rows,
  common,
  reset,
}: {
  columns: Column[]
  rows: ComparisonRow[]
  common: boolean
  reset: () => void
}) {
  const { tr } = useLocale()
  const pending = columns.some((c) => c.waiting)
  if (!rows.length && !pending)
    return (
      <EmptyState
        compact
        kind="rank"
        title={tr('Aucune source commune')}
        actions={
          <Button size="sm" onClick={reset}>
            {tr(allSources)}
          </Button>
        }
      >
        {tr('Aucune plateforme n’a noté tous les titres de cette sélection.')}
      </EmptyState>
    )
  return (
    <>
      <div className="matchMatrix" role="table" aria-label={tr('Notes par source')} aria-busy={pending}>
        <TableHead columns={columns} label={tr('Sources')} />
        {rows.map((row) => {
          const leader = leadingIndex(row)
          return (
            <MatrixRow
              key={row.key}
              label={<Source name={row.name} />}
              community={row.name === communityName}
            >
              {row.ratings.map((rating, i) => {
                const column = columns[i]
                return (
                  <div key={column.id} role="cell" className="metricValue">
                    {rating ? (
                      <>
                        <div>
                          <strong>{rating.positive ? rating.raw : scoreText(rating.value)}</strong>
                          {leader === i && (
                            <Trophy role="img" aria-label={tr('Meilleure note')} size={14} />
                          )}
                          <VoteCount rating={rating} compact icon />
                        </div>
                        <span className="matchTrack" aria-hidden>
                          <i style={{ width: Math.min(100, rating.value * 10) + '%' }} />
                        </span>
                      </>
                    ) : column.loading || (row.name === communityName && column.waiting) ? (
                      <span className="skeleton" />
                    ) : (
                      <span aria-label={tr('Sans note')}>—</span>
                    )}
                  </div>
                )
              })}
            </MatrixRow>
          )
        })}
        {pending &&
          Array.from({ length: Math.max(0, 4 - rows.length) }, (_, i) => (
            <MatrixRow key={'ghost' + i} label={<span className="skeleton" />}>
              {columns.map((c) => (
                <div role="cell" key={c.id}>
                  <span className="skeleton" />
                </div>
              ))}
            </MatrixRow>
          ))}
      </div>
      {!pending && !common && rows.every((row) => !row.ratings.some(Boolean)) && (
        <p className="compareNote">{tr('Aucune note pour ce titre')}</p>
      )}
    </>
  )
}

function SeasonTable({
  columns,
  stats,
  reset,
}: {
  columns: Column[]
  stats: ReturnType<typeof analyze>[]
  reset?: () => void
}) {
  const { tr } = useLocale()
  const seasons = [...new Set(stats.flatMap((s) => s.seasons.map((p) => p.s)))].sort(
    (a, b) => Number(a) - Number(b),
  )
  const pending = columns.some((c) => c.waiting)
  if (!seasons.length && !pending)
    return (
      <EmptyState compact kind="rank" title={tr('Épisodes indisponibles')}>
        {tr('Choisis un autre titre pour comparer.')}
      </EmptyState>
    )
  if (reset && !pending && stats.every((s) => !s.rated.length))
    return (
      <EmptyState
        compact
        kind="rank"
        title={tr('Aucune note à afficher')}
        actions={
          <Button size="sm" onClick={reset}>
            {tr(allSources)}
          </Button>
        }
      >
        {tr('Cette source n’a noté aucun épisode de la sélection.')}
      </EmptyState>
    )
  const metrics = [
    ['Épisodes notés', ...stats.map((s) => s.rated.length || '—')],
    ['Moyenne des épisodes', ...stats.map((s) => scoreText(s.avg))],
    ['Médiane', ...stats.map((s) => scoreText(s.median))],
    ['Écart-type', ...stats.map((s) => s.deviation?.toFixed(2) ?? '—')],
    [
      'Meilleur épisode',
      ...stats.map((s) => {
        const best = s.rated.reduce((best, p) => (p.v > best.v ? p : best), s.rated[0])
        return best ? (
          <>
            <small>{code(best)}</small>
            {scoreText(best.v)}
          </>
        ) : (
          '—'
        )
      }),
    ],
  ] as const
  return (
    <div
      className="matchMatrix seasonMatrix"
      role="table"
      aria-label={tr('Comparatif des saisons')}
      aria-busy={pending}
    >
      <TableHead columns={columns} label={tr('Saisons')} />
      {seasons.map((season) => (
        <MatrixRow key={season} label={tr('Saison') + ' ' + season}>
          {columns.map((c, i) => {
            const s = stats[i].seasons.find((v) => v.s === season)
            const avg = s?.avg
            const tone = scale(avg)
            return (
              <div role="cell" key={c.id} className="seasonCell">
                <span
                  className={c.loading ? 'ratingTile skeleton' : 'ratingTile'}
                  data-empty={avg == null}
                  style={avg == null ? undefined : { backgroundColor: tone.fill, color: tone.ink }}
                >
                  {c.loading ? '' : scoreText(avg)}
                </span>
                {s && (
                  <small title={tr('Épisodes notés')}>
                    {s.count} / {s.row.length}
                  </small>
                )}
              </div>
            )
          })}
        </MatrixRow>
      ))}
      {metrics.map(([label, ...values]) => (
        <MatrixRow key={label} label={tr(label)}>
          {columns.map((c, i) => (
            <div className="seasonSummary" key={c.id} role="cell">
              {c.loading ? <span className="skeleton" /> : values[i]}
            </div>
          ))}
        </MatrixRow>
      ))}
    </div>
  )
}
type Entry = { id: string; card?: Card }

// Keep searches and the draft local. Loading the selected ratings happens only on confirmation.
function SelectionPicker({
  selection,
  columns,
  commit,
  close,
}: {
  selection: Title[]
  columns: Column[]
  commit: (draft: Entry[]) => void
  close: () => void
}) {
  const { tr } = useLocale()
  const [draft, setDraft] = useState<Entry[]>(() => columns.map(({ id, card }) => ({ id, card })))
  const selected = draft.map((c) => c.id)
  const remove = (id: string) => setDraft((old) => old.filter((c) => c.id !== id))
  function toggle(card: Card) {
    if (selected.includes(card.id)) remove(card.id)
    else if (draft.length < comparisonLimit) setDraft([...draft, { id: card.id, card }])
  }
  const heading = tr('Choisis 2 à 5 titres')
  return (
    <Modal close={close} label={heading}>
      <Finder
        heading={heading}
        selection={selection}
        pending={false}
        onPick={toggle}
        multiple={{ selected, limit: comparisonLimit }}
      />
      <div className="matchDraft">
        <div className="draftPosters">
          {draft.map(({ id, card }) => {
            const label = tr('Retirer') + ' · ' + (card?.name ?? id)
            return (
              <button key={id} type="button" onClick={() => remove(id)} title={label} aria-label={label}>
                <Artwork src={card?.poster} />
                <span>
                  <X size={12} />
                </span>
              </button>
            )
          })}
          {Array.from({ length: comparisonLimit - draft.length }, (_, i) => (
            <span key={i} aria-hidden>
              {draft.length + i + 1}
            </span>
          ))}
        </div>
        <div className="draftActions">
          <Button size="sm" variant="ghost" disabled={!draft.length} onClick={() => setDraft([])}>
            {tr('Tout effacer')}
          </Button>
          <Button variant="primary" disabled={draft.length < 2} onClick={() => commit(draft)}>
            {tr('Comparer')}{' '}
            <span aria-live="polite">
              {draft.length} / {comparisonLimit}
            </span>
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function nextState(params: URLSearchParams, previous?: string[]) {
  const state = comparisonState(params)
  return { ...state, slots: comparisonSlots(state.ids, previous) }
}

export function Compare({ selection, query }: { selection: Title[]; query: string }) {
  const { tr, local, locale } = useLocale()
  const [state, setState] = useState(() => nextState(new URLSearchParams(query)))
  const { ids, slots, common, seasons, source } = state
  const [edit, pick] = useState<string | null>(null)
  const [copy, setCopy] = useState<'ready' | 'ok' | 'manual'>('ready')
  const [picked, remember] = useState<Card[]>([])
  const { row, edges, scroll } = useRail(ids.length, false)
  const reveal = useRef<string | null>(null)
  const path = local(comparisonPath(state))
  const full = ids.length >= comparisonLimit
  const canShowSeasons = supportsSeasons(ids)
  const results = useColumns(ids, slots, selection)
  const stats = seasons
    ? results.map(({ title }) => analyze(points(title?.episodes ?? [], source)))
    : undefined
  const rows = stats
    ? []
    : comparisonRows(
        results.map((c) => c.title),
        common,
      )
  const columns = results.map((c, i) => {
    const card = c.title ?? picked.find((p) => p.id === c.id)
    const score = stats ? stats[i].avg : columnAverage(rows, i)
    return {
      ...c,
      card: card && localTitle(card, locale),
      score,
      positive: score === null ? rows.find((r) => r.positive && r.ratings[i])?.ratings[i] : undefined,
      loading: seasons ? c.loadingDetail || (source === communityName && c.waiting) : c.loading,
    }
  })
  const availableSources = new Set(
    seasons
      ? columns.flatMap((c) => c.title?.episodes.flatMap((ep) => Object.keys(ep.scores)) ?? [])
      : [],
  )
  const sources = [
    allSources,
    ...audienceSources.filter(
      (name) => name === communityName || availableSources.has(name) || source === name,
    ),
  ]
  const loading = columns.some((c) => c.waiting)
  function change(patch: Partial<ComparisonState>, replace = false) {
    const merged = { ...state, ...patch }
    const showSeasons = merged.seasons && supportsSeasons(merged.ids)
    const next = {
      ...merged,
      seasons: showSeasons,
      common: !showSeasons && merged.common,
      source: showSeasons ? merged.source : undefined,
      slots: comparisonSlots(merged.ids, slots),
    }
    const url = local(comparisonPath(next))
    if (url !== path) {
      if (replace) history.replaceState(null, '', url)
      else history.pushState(null, '', url)
      setState(next)
      setCopy('ready')
    }
    pick(null)
  }
  useEffect(() => {
    function back() {
      setState((current) => nextState(new URLSearchParams(location.search), current.slots))
      setCopy('ready')
      pick(null)
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    if (copy !== 'ok') return
    const id = setTimeout(() => setCopy('ready'), 2200)
    return () => clearTimeout(id)
  }, [copy])
  useEffect(() => {
    const rail = row.current
    const index = reveal.current ? ids.indexOf(reveal.current) : -1
    reveal.current = null
    if (!rail || index < 0 || rail.scrollWidth <= rail.clientWidth) return
    const el = rail.children[index]
    const rect = el.getBoundingClientRect()
    const frame = rail.getBoundingClientRect()
    if (rect.right > frame.right || rect.left < frame.left)
      rail.scrollBy({
        left: rect.right > frame.right ? rect.right - frame.right : rect.left - frame.left,
      })
  }, [ids, row])
  function commit(draft: Entry[]) {
    const next = draft.map((c) => c.id)
    if (next.length < 2 || next.length > comparisonLimit || new Set(next).size !== next.length) return
    remember(draft.flatMap((c) => c.card ?? []))
    reveal.current = next.findLast((id) => !ids.includes(id)) ?? null
    change({ ids: next })
  }
  function choose(card: Card) {
    if (ids.includes(card.id)) return
    commit(columns.map((c) => (c.id === edit ? { id: card.id, card } : c)))
  }
  const pair = columns.length === 2
  const descending = orderByRating(columns, false)
  const ascending = orderByRating(columns, true)
  const sorted = descending.every((id, i) => id === ids[i])
  const sort = () => {
    const order = pair ? [...ids].reverse() : sorted ? ascending : descending
    reveal.current = order[0]
    change({ ids: order })
  }
  const heading = tr('Remplacer un titre')
  return (
    <main
      className="wrap comparePage"
      data-count={ids.length}
      style={{ '--columns': ids.length } as CSSProperties}
    >
      <header className="compareHead">
        <div>
          <h1>{tr('Comparer des titres')}</h1>
          <span className="compareCapacity" aria-live="polite">
            {ids.length} / {comparisonLimit}
          </span>
        </div>
        <div className="compareActions">
          <IconButton
            label={tr(
              pair ? 'Inverser' : sorted ? 'Trier par note croissante' : 'Trier par note décroissante',
            )}
            disabled={!pair && (loading || descending.every((id, i) => id === ascending[i]))}
            onClick={sort}
          >
            {pair ? <ArrowLeftRight /> : sorted ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
          </IconButton>
          <Button
            className="compareCopy"
            aria-label={tr(copy === 'ok' ? 'Lien copié' : 'Copier le lien')}
            title={tr(copy === 'ok' ? 'Lien copié' : 'Copier le lien')}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + path)
                setCopy('ok')
              } catch {
                setCopy('manual')
              }
            }}
          >
            {copy === 'ok' ? <Check /> : <Link2 />}
            <span>{tr(copy === 'ok' ? 'Lien copié' : 'Copier le lien')}</span>
          </Button>
          <Button variant="primary" onClick={() => pick('edit')}>
            {full ? <ListFilter /> : <Plus />}
            {tr(full ? 'Modifier les titres' : 'Ajouter des titres')}
          </Button>
        </div>
      </header>
      {copy === 'manual' && (
        <Field
          value={location.origin + path}
          readOnly
          label={tr('Lien à copier')}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="matchShelf">
        <div className="matchCards" ref={row}>
          {columns.map((column) => (
            <TitleCard
              key={column.id}
              column={column}
              scoreLabel={
                seasons ? 'Moyenne des épisodes' : common ? 'Sources communes' : 'Score global sur 10'
              }
              episodeAverage={seasons}
              replace={() => pick(column.id)}
              remove={pair ? undefined : () => change({ ids: ids.filter((id) => id !== column.id) })}
            />
          ))}
        </div>
        {!edges[0] && (
          <IconButton size="sm" label={tr('Titre précédent')} onClick={() => scroll(-1)}>
            <ChevronLeft />
          </IconButton>
        )}
        {!edges[1] && (
          <IconButton size="sm" label={tr('Titre suivant')} onClick={() => scroll(1)}>
            <ChevronRight />
          </IconButton>
        )}
      </div>
      <section className="matchPanel">
        <div className="matchSwitch">
          {canShowSeasons ? (
            <Segmented
              label={tr('Vue du comparatif')}
              options={[
                ['ratings', 'Notes par source', ChartNoAxesColumn],
                ['seasons', 'Saisons', Grid2X2],
              ]}
              value={seasons ? 'seasons' : 'ratings'}
              onChange={(mode) => change({ seasons: mode === 'seasons' }, true)}
            />
          ) : (
            <h2>{tr('Notes par source')}</h2>
          )}
          {seasons ? (
            <Choice
              sources
              label={tr('Source des notes')}
              options={sources}
              value={source ?? allSources}
              onChange={(name) => change({ source: audienceSources.find((s) => s === name) }, true)}
            />
          ) : (
            <button
              type="button"
              className="commonSwitch"
              role="switch"
              aria-checked={common}
              onClick={() => change({ common: !common }, true)}
            >
              <span aria-hidden="true" />
              {tr('Sources communes')}
            </button>
          )}
        </div>
        {common && (
          <p className="commonHint">
            {tr('Les scores sont recalculés avec les plateformes qui ont noté tous les titres.')}
          </p>
        )}
        {stats ? (
          <SeasonTable
            columns={columns}
            stats={stats}
            reset={source ? () => change({ source: undefined }, true) : undefined}
          />
        ) : (
          <RatingsTable
            columns={columns}
            rows={rows}
            common={common}
            reset={() => change({ common: false }, true)}
          />
        )}
        <div className="matrixFoot">
          <small>
            {seasons
              ? tr('Moyenne sur 10 par saison et nombre d’épisodes notés sur le total.')
              : tr(
                  'Notes sur 10 et pourcentages d’avis positifs. Un tiret indique une valeur indisponible.',
                )}
          </small>
          <a href={local('/methodology')}>
            {tr('Voir la méthode')} <ArrowUpRight size={14} aria-hidden />
          </a>
        </div>
      </section>
      {edit === 'edit' ? (
        <SelectionPicker
          selection={selection}
          columns={columns}
          commit={commit}
          close={() => pick(null)}
        />
      ) : (
        edit !== null && (
          <Modal close={() => pick(null)} label={heading}>
            <Finder
              heading={heading}
              selection={selection}
              pending={false}
              exclude={ids}
              onPick={choose}
            />
          </Modal>
        )
      )}
    </main>
  )
}
