import { language, localURL, localTitle } from '../shared/locale.ts'
import { useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import { displayTitle, suggestionsFor } from './loading.ts'
import { refreshMs } from '../shared/freshness.ts'
import { useClock } from './useClock.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import {
  labels,
  singular,
  scoreText,
  aggregate,
  inAverage,
  type Title,
  type Card,
  type Kind,
} from '../shared/model.ts'
import { categoryPath, categoryTitle, pageKind, kinds, topics, titlePath } from '../shared/pages.ts'
import { picks } from '../shared/picks.ts'
import { scale } from './ui/scale.ts'
import { Choice, Button, Field, IconButton, Loader, Segmented } from './ui/components.tsx'
import { Artwork, CollectionLoading, EmptyState, RankingRows } from './ui/feedback.tsx'
import { useResource } from './useResource.ts'
export function navigate(path: string) {
  window.dispatchEvent(new Event('wp:navigate'))
  location.assign(
    path.includes('lang=')
      ? path
      : localURL(path, language(new URLSearchParams(location.search).get('lang'))),
  )
}
export const visit = (id: string) => navigate(titlePath({ id }))
export function Shelf({ items }: { items: Card[] }) {
  const { tr, local } = useLocale()

  return (
    <div className={'shelf' + (items.every((p) => p.kind === 'game') ? ' games' : '')}>
      {items.map((p) => (
        <a key={p.id} href={local(titlePath(p))}>
          <Artwork src={p.poster} />
          <b>{p.name}</b>
          <small>{[tr(singular[p.kind]), p.year].filter(Boolean).join(' · ')}</small>
        </a>
      ))}
    </div>
  )
}
const filters = Object.entries(labels)
export function Finder({
  selection,
  pending,
  onPick,
  bookmarks,
  exclude = [],
  heading,
  multiple,
}: {
  selection: Title[]
  pending: boolean
  onPick?: (c: Card) => void
  bookmarks?: Card[]
  exclude?: readonly string[]
  heading?: string
  multiple?: { selected: string[]; limit: number }
}) {
  const { tr, local } = useLocale()

  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState('')
  const q = query.trim()
  const remote = q.length >= 2
  const {
    data,
    error,
    pending: loading,
    retry,
  } = useResource<Card[]>(remote ? '/ui/search?q=' + encodeURIComponent(q) : '', { delay: 250 })
  const suggestions = [...selection, ...picks.filter((p) => !selection.some((t) => t.id === p.id))]
  const [last, remember] = useState<Card[]>([])
  useEffect(() => {
    if (data) remember(data)
    else if (!q) remember([])
  }, [data, q])
  const all = !q ? suggestions : (data ?? suggestionsFor(q, last, suggestions))
  const results = all
    .filter((c) => !exclude.includes(c.id) && (!filter || c.kind === filter))
    .slice(0, remote ? 30 : 6)
  function clear() {
    setQuery('')
    input.current?.focus()
  }
  const other = !!filter && all.length > 0
  const full = multiple && multiple.selected.length >= multiple.limit
  return (
    <>
      <h2>{heading ?? tr(bookmarks ? 'Ajouter un titre' : 'Rechercher')}</h2>
      <Field
        ref={input}
        label={tr('Rechercher un titre')}
        hideLabel
        icon={Search}
        maxLength={100}
        type="search"
        autoComplete="off"
        placeholder={tr('Série, film, jeu ou animé…')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        action={
          query && (
            <IconButton label={tr('Effacer')} variant="ghost" size="sm" onClick={clear}>
              <X />
            </IconButton>
          )
        }
        onKeyDown={(e) => {
          if (
            e.key === 'Enter' &&
            results.length &&
            remote &&
            (!full || multiple.selected.includes(results[0].id))
          )
            onPick ? onPick(results[0]) : visit(results[0].id)
        }}
      />
      <Segmented
        filters
        label={tr('Catégorie')}
        options={[['', 'Tout'], ...filters]}
        value={filter}
        onChange={setFilter}
      />
      <div className="results" aria-busy={loading}>
        {(loading || (!q && pending)) && !results.length ? (
          <CollectionLoading rows search />
        ) : error ? (
          <EmptyState
            compact
            kind="offline"
            title={tr('Recherche interrompue')}
            actions={
              <Button onClick={retry}>
                <RefreshCw />
                Réessayer
              </Button>
            }
          >
            {tr('Ta recherche est conservée. Relance-la quand la connexion revient.')}
          </EmptyState>
        ) : results.length || q.length === 1 ? (
          <>
            <small className="searchMeta" role="status">
              {q.length === 1
                ? tr('La recherche démarre à partir de deux caractères.')
                : remote && !loading
                  ? results.length + ' ' + tr(results.length > 1 ? 'résultats' : 'résultat')
                  : tr('Suggestions')}
              {loading && <Loader compact label={tr('Recherche en cours…')} />}
            </small>
            {results.map((c) => {
              const contents = (
                <>
                  <Artwork src={c.poster} />
                  <span>
                    <b>{c.name}</b>
                    <small>{[tr(singular[c.kind]), c.year].filter(Boolean).join(' · ')}</small>
                  </span>
                </>
              )
              if (bookmarks || multiple) {
                const saved = multiple
                  ? multiple.selected.includes(c.id)
                  : bookmarks!.some((item) => item.id === c.id)
                return (
                  <button
                    type="button"
                    className="saveResult"
                    key={c.id}
                    disabled={full && !saved}
                    aria-pressed={saved}
                    onClick={() => onPick?.(c)}
                  >
                    {contents}
                    {multiple ? saved ? <Check /> : <Plus /> : saved ? <BookmarkCheck /> : <Bookmark />}
                  </button>
                )
              }
              return (
                <a
                  key={c.id}
                  href={local(titlePath(c))}
                  onClick={
                    onPick
                      ? (event) => {
                          event.preventDefault()
                          onPick(c)
                        }
                      : undefined
                  }
                >
                  {contents}
                  <ChevronRight />
                </a>
              )
            })}
          </>
        ) : (
          <EmptyState
            kind="search"
            compact
            title={tr('Aucun résultat')}
            actions={
              <Button onClick={other ? () => setFilter('') : clear}>
                {other ? 'Voir toutes les catégories' : 'Effacer la recherche'}
              </Button>
            }
          >
            {other
              ? tr('Aucun titre dans cette catégorie. Essaie les autres formats.')
              : tr('Aucun titre pour «') +
                ' ' +
                q +
                ' ' +
                tr('». Essaie un titre plus court ou sa version originale.')}
          </EmptyState>
        )}
      </div>
    </>
  )
}

export function useLivePicks(
  kind: Kind | 'home',
  enabled: boolean,
  initial: Title[] = [],
  priorityIds: string[] = [],
) {
  const { locale } = useLocale()
  const [attempt, restart] = useState(0)
  const [byId, setById] = useState<Map<string, Title>>(new Map())
  const [ranking, publishRanking] = useState(byId)
  const [started] = useState(() => Date.now())
  const [finished, finish] = useState('')
  const [settled, setSettled] = useState(new Set<string>())
  const targets = picks.filter((p) => p.kind === kind)
  const cache = useRef(new Map<string, Title>())
  const priority = [...new Set(priorityIds)].join(',')
  const now = useClock()
  const cycle = now && !document.hidden ? 1 + Math.floor((now - started) / refreshMs) : 0
  const allItems = initial.map((t) => localTitle(displayTitle(t, byId.get(t.id), now), locale))
  const rankItems = initial
    .filter((t) => t.kind === kind)
    .map((t) => localTitle(displayTitle(t, ranking.get(t.id), now), locale))
  const subset = initial
    .filter((t) => !t.cached)
    .map((t) => t.id)
    .join(',')
  useEffect(() => {
    if (!enabled || !cycle) return
    const cancel = new AbortController()
    const pinned = priority.split(',')
    const fresh = new Set(
      initial
        .filter((t) => !t.cached && Date.now() - Date.parse(t.fetchedAt) < refreshMs)
        .map((t) => t.id),
    )
    for (const [id, t] of cache.current)
      if (Date.now() - Date.parse(t.fetchedAt) < refreshMs && !t.cached) fresh.add(id)
    const missing = picks
      .filter((p) => (p.kind === kind || pinned.includes(p.id)) && !fresh.has(p.id))
      .sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)))
    // Keep an existing ranking stationary while the batch is in flight.
    // For a cold page publish one useful first screen, then the final order.
    let published = initial.filter((t) => t.kind === kind && fresh.has(t.id)).length
    const firstLoad = !cache.current.size
    async function loadItem(item: Card) {
      try {
        const r = await fetch('/ui/standing/' + item.id, {
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(25000)]),
        })
        if (r.ok) {
          const title: Title = await r.json()
          if (cancel.signal.aborted || title.id !== item.id) return
          const prior = cache.current.get(item.id)
          const next = prior ? displayTitle(prior, title, Date.now()) : title
          cache.current.set(item.id, next)
          const snapshot = new Map(cache.current)
          setById(snapshot)
          if (firstLoad && item.kind === kind && !next.cached && ++published === 5)
            publishRanking(snapshot)
        }
      } catch {
        /* Preserve the other titles when one connector is unavailable. */
      }
    }
    void Promise.all(
      Array.from({ length: kind === 'anime' ? 1 : 2 }, async () => {
        while (missing.length) {
          if (cancel.signal.aborted) return
          const item = missing.shift()
          if (item) await loadItem(item)
        }
      }),
    ).then(() => {
      if (cancel.signal.aborted) return
      if (kind !== 'home') publishRanking(new Map(cache.current))
      setSettled((previous) => new Set([...previous, ...pinned]))
      finish(kind)
    })
    return () => cancel.abort()
  }, [enabled, kind, attempt, priority, subset, cycle])
  const items = allItems.filter((t) => t.kind === kind)
  const loaded = items.filter((t) => !t.cached).length
  return {
    items,
    rankItems,
    waitingFor: (id: string) => !settled.has(id) && !!allItems.find((t) => t.id === id)?.cached,
    loaded,
    allItems,
    total: targets.length,
    complete: finished === kind || (loaded === targets.length && rankItems.every((t) => !t.cached)),
    retry: () => {
      finish('')
      restart((n) => n + 1)
    },
  }
}
export function Catalog({ selection, route }: { selection: Title[]; route: string }) {
  const { tr, local } = useLocale()

  const kind = pageKind(route) ?? 'series'
  const rank = route.startsWith('/rankings/')
  const fetched = useLivePicks(kind, true, selection)
  const list = rank ? fetched.rankItems : fetched.items
  const waiting = !fetched.complete
  const partial = fetched.complete && (fetched.loaded < fetched.total || list.some((t) => t.cached))
  const [sort, setSort] = useState(kind === 'game' ? 'Steam' : 'Score global')
  const sources = [
    ...new Set([
      ...(kind === 'game' ? ['Steam'] : []),
      'Score global',
      'Watch Peak',
      ...list.flatMap((t) => t.ratings.map((r) => r.source)).sort(),
    ]),
  ]
  const current = sources.includes(sort) ? sort : sources[0]
  const score = (t: Title, key = current) =>
    key === 'Score global'
      ? aggregate(t.ratings)
      : (t.ratings.find((r) => r.source === key)?.value ?? null)
  const sorted = list.filter((t) => score(t) !== null).sort((a, b) => score(b)! - score(a)!)
  const retry = (
    <Button size="sm" onClick={fetched.retry}>
      <RefreshCw />
      {tr('Réessayer')}
    </Button>
  )
  return (
    <main className="wrap page">
      <div className="crumbs">
        <a href={local('/')}>{tr('Accueil')}</a>
        <ChevronRight />
        {rank ? tr('Classements') : tr('Explorer')}
      </div>
      <h1>{tr(categoryTitle(kind, rank))}</h1>
      <p>
        {rank
          ? tr(
              'Le classement évolue avec les notes des plateformes et les notes Watch Peak. Choisis une source pour comparer ses résultats.',
            )
          : tr(topics[kind])}
      </p>
      <div className="tools catalogTools">
        <div className="filters catalogFilter" aria-label={tr('Type de média')}>
          {kinds.map((k) => (
            <a
              key={k}
              href={local(categoryPath(k, rank))}
              aria-current={k === kind ? 'page' : undefined}
            >
              {tr(labels[k])}
            </a>
          ))}
        </div>
        {rank && (
          <Choice
            sources
            label={tr('Classer par source')}
            hint={(v) => list.filter((t) => score(t, v) !== null).length + ' / ' + fetched.total}
            value={current}
            onChange={setSort}
            options={sources}
          />
        )}
      </div>
      {rank && !!list.length && (
        <div className="standingsInfo">
          <small>
            {sorted.length} {tr(sorted.length > 1 ? 'titres' : 'titre')} {tr('sur')} {fetched.total} ·{' '}
            <Source name={current} />
          </small>
          {waiting && (
            <Loader label={tr('Actualisation ·') + ' ' + fetched.loaded + ' / ' + fetched.total} />
          )}
        </div>
      )}
      {waiting && !list.length ? (
        <CollectionLoading rows={rank} games={kind === 'game'} />
      ) : !list.length ? (
        <div className="panel">
          <EmptyState kind="offline" title={tr('Sélection indisponible')} actions={retry}>
            {tr('Les sources ne répondent pas pour le moment.')}
          </EmptyState>
        </div>
      ) : (
        <>
          {partial && (
            <div className="notice" role="status">
              {tr('Certaines fiches n’ont pas pu être actualisées.')}
              {retry}
            </div>
          )}
          {rank ? (
            sorted.length || waiting ? (
              <div className="ranking panel" aria-busy={waiting}>
                {sorted.map((t, i) => {
                  const global = current === 'Score global'
                  const rating = t.ratings.find((r) => r.source === current)
                  const own = t.ratings.find((r) => r.source === 'Watch Peak')
                  return (
                    <div key={t.id} className="rankingRow">
                      <a href={local(titlePath(t))}>
                        <em>{i + 1}</em>
                        <Artwork src={t.poster} />
                        <span>
                          <b>{t.name}</b>
                          <small>{t.year}</small>
                        </span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </a>
                      <div className="rankSources">
                        {global ? (
                          <>
                            <span className="rankCommunity">
                              <Source name="Watch Peak" />
                              <strong aria-label={own ? undefined : tr('Sans note')}>
                                {scoreText(own?.value)}
                              </strong>
                            </span>
                            {t.ratings
                              .filter((r) => inAverage(r) && r.source !== 'Watch Peak')
                              .map((r) => (
                                <Source key={r.source} name={r.source} />
                              ))}
                          </>
                        ) : (
                          <Source name={current} />
                        )}
                      </div>
                      <strong
                        style={{
                          color:
                            current === 'Watch Peak' ? 'var(--primary-hover)' : scale(score(t)).label,
                        }}
                      >
                        {rating?.positive ? rating.raw : scoreText(score(t))}
                      </strong>
                    </div>
                  )
                })}
                {waiting && <RankingRows count={fetched.total - sorted.length} />}
              </div>
            ) : (
              <EmptyState
                kind="rank"
                title={tr('Pas encore de classement')}
                actions={
                  <Button onClick={() => navigate(categoryPath(kind))}>
                    Explorer
                    <ArrowRight />
                  </Button>
                }
              >
                {tr('Les titres apparaîtront dès qu’une moyenne sera disponible.')}
              </EmptyState>
            )
          ) : (
            <Shelf items={list} />
          )}
        </>
      )}
      {rank && !sorted.length && list.length > 0 && (
        <noscript>
          <ul>
            {list.map((t) => (
              <li key={t.id}>
                <a href={local(titlePath(t))}>{t.name}</a>
              </li>
            ))}
          </ul>
        </noscript>
      )}
      <p className="collectionNote">
        <a href={local(categoryPath(kind, !rank))}>{tr(categoryTitle(kind, !rank))}</a> ·{' '}
        <a href={local('/methodology')}>{tr('Sources et méthode')}</a>
      </p>
    </main>
  )
}
