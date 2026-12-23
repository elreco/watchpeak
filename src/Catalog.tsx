import { language, localURL, localTitle } from '../shared/locale.ts'
import { useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import { currentTitle, refreshMs } from '../shared/freshness.ts'
import { useClock } from './useClock.ts'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, Compass, RefreshCw, Search, X } from 'lucide-react'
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
import { Artwork, CollectionLoading, EmptyState } from './ui/feedback.tsx'
import { useResource } from './useResource.ts'
export function navigate(path: string) {
  window.dispatchEvent(new Event('wp:navigate'))
  location.assign(
    path.includes('lang=')
      ? path
      : localURL(path, language(new URLSearchParams(location.search).get('lang'))),
  )
}
export const visit = (id: string) => navigate('/titre/' + id)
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
export function Finder({ selection, pending }: { selection: Title[]; pending: boolean }) {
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
  } = useResource<Card[]>(remote ? '/ui/search?q=' + encodeURIComponent(q) : '', 250)
  const suggestions = [...selection, ...picks.filter((p) => !selection.some((t) => t.id === p.id))]
  const all = remote ? (data ?? []) : suggestions
  const results = all.filter((c) => !filter || c.kind === filter).slice(0, remote ? 30 : 6)
  function clear() {
    setQuery('')
    input.current?.focus()
  }
  const other = !!filter && all.length > 0
  return (
    <>
      <h2>{tr('Rechercher')}</h2>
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
          if (e.key === 'Enter' && results.length && remote) visit(results[0].id)
        }}
      />
      <Segmented
        filters
        label={tr('Catégorie')}
        options={[['', 'Tout'], ...filters]}
        value={filter}
        onChange={setFilter}
      />
      <div className="results">
        {loading || (!q && pending) ? (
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
        ) : q.length === 1 ? (
          <EmptyState kind="search" compact title={tr('Encore un caractère')}>
            {tr('La recherche démarre à partir de deux caractères.')}
          </EmptyState>
        ) : results.length ? (
          <>
            <small role="status">
              {remote
                ? results.length + ' ' + tr(results.length > 1 ? 'résultats' : 'résultat')
                : tr('Suggestions')}
            </small>
            {results.map((c) => (
              <a key={c.id} href={local(titlePath(c))}>
                <Artwork src={c.poster} />
                <span>
                  <b>{c.name}</b>
                  <small>{[tr(singular[c.kind]), c.year].filter(Boolean).join(' · ')}</small>
                </span>
                <ChevronRight />
              </a>
            ))}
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
  kind: Kind,
  enabled: boolean,
  initial: Title[] = [],
  priorityIds: string[] = [],
) {
  const { locale } = useLocale()
  const [attempt, restart] = useState(0)
  const [byId, setById] = useState<Map<string, Title>>(new Map())
  const [finished, finish] = useState('')
  const targets = picks.filter((p) => p.kind === kind)
  const cache = useRef(new Map<string, Title>())
  const priority = priorityIds.join(',')
  const now = useClock()
  const cycle = now && !document.hidden ? Math.floor(now / refreshMs) : 0
  const allItems = initial.map((t) => localTitle(currentTitle(byId.get(t.id) ?? t, now), locale))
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
      if (Date.now() - Date.parse(t.fetchedAt) >= refreshMs) cache.current.delete(id)
    const missing = picks
      .filter(
        (p) =>
          (p.kind === kind || pinned.includes(p.id)) && !fresh.has(p.id) && !cache.current.has(p.id),
      )
      .sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)))
    finish('')
    async function loadItem(item: Card) {
      try {
        const r = await fetch('/ui/standing/' + item.id, {
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(25000)]),
        })
        if (r.ok) {
          const title: Title = await r.json()
          if (cancel.signal.aborted) return
          cache.current.set(item.id, title)
          setById(new Map(cache.current))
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
      if (!cancel.signal.aborted) finish(kind)
    })
    return () => cancel.abort()
  }, [enabled, kind, attempt, priority, subset, cycle])
  const items = allItems.filter((t) => t.kind === kind)
  const loaded = items.filter((t) => !t.cached).length
  return {
    items,
    loaded,
    allItems,
    total: targets.length,
    complete: finished === kind,
    retry: () => {
      for (const p of targets) if (cache.current.get(p.id)?.cached) cache.current.delete(p.id)
      finish('')
      restart((n) => n + 1)
    },
  }
}
export function Catalog({
  selection,
  saved,
  route,
}: {
  selection: Title[]
  saved: Card[]
  route: string
}) {
  const { tr, local } = useLocale()

  const kind = pageKind(route) ?? 'series'
  const rank = route.startsWith('/classements/')
  const live = route !== '/liste'
  const fetched = useLivePicks(kind, live, selection)
  const list = live ? fetched.items : selection.filter((t) => t.kind === kind)
  const waiting = live && !fetched.complete
  const partial =
    live && fetched.complete && (fetched.loaded < fetched.total || list.some((t) => t.cached))
  const [sort, setSort] = useState(kind === 'game' ? 'Steam' : 'Score global')
  const sources = [
    ...new Set([
      ...(kind === 'game' ? ['Steam'] : []),
      'Score global',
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
  if (route === '/liste')
    return (
      <main className="wrap page">
        <h1>{tr('Ma liste')}</h1>
        <p>
          {saved.length
            ? saved.length +
              ' ' +
              tr(saved.length > 1 ? 'titres enregistrés' : 'titre enregistré') +
              ' ' +
              tr('sur cet appareil.')
            : tr('Tes favoris sur cet appareil.')}
        </p>
        {saved.length ? (
          <Shelf items={saved} />
        ) : (
          <div className="panel">
            <EmptyState
              kind="saved"
              title={tr('Ta liste est vide')}
              actions={
                <Button variant="primary" onClick={() => navigate(categoryPath(kind))}>
                  <Compass />
                  Explorer les titres
                </Button>
              }
            >
              {tr('Sur une fiche, appuie sur « Ma liste » pour retrouver le titre ici.')}
            </EmptyState>
          </div>
        )}
      </main>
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
              'Le classement évolue avec les notes des plateformes et les votes Watch Peak. Choisis une source pour comparer ses résultats.',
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
          <EmptyState
            kind="offline"
            title={tr('Sélection indisponible')}
            actions={live ? retry : undefined}
          >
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
            !sorted.length && waiting ? (
              <Shelf items={list} />
            ) : sorted.length ? (
              <div className="ranking panel">
                {sorted.map((t, i) => (
                  <a key={t.id} href={local(titlePath(t))}>
                    <em>{i + 1}</em>
                    <Artwork src={t.poster} />
                    <span>
                      <b>{t.name}</b>
                      <small>
                        {t.year} ·{' '}
                        {t.ratings
                          .filter((r) =>
                            current === 'Score global' ? inAverage(r) : r.source === current,
                          )
                          .map((r) => (
                            <Source key={r.source} name={r.source} />
                          ))}
                      </small>
                    </span>
                    <strong style={{ color: scale(score(t)).label }}>
                      {current === 'Steam'
                        ? t.ratings.find((r) => r.source === current)?.raw
                        : scoreText(score(t))}
                    </strong>
                    <ChevronRight />
                  </a>
                ))}
              </div>
            ) : (
              !waiting && (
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
            )
          ) : (
            <Shelf items={list} />
          )}
          {waiting && !rank && (
            <div className="moreTitles">
              <Loader
                label={
                  tr('Chargement des animés ·') +
                  ' ' +
                  fetched.loaded +
                  ' ' +
                  tr('sur') +
                  ' ' +
                  fetched.total
                }
              />
            </div>
          )}
        </>
      )}
      <p className="collectionNote">
        <a href={local(categoryPath(kind, !rank))}>{tr(categoryTitle(kind, !rank))}</a> ·{' '}
        <a href={local('/methode')}>{tr('Sources et méthode')}</a>
      </p>
    </main>
  )
}
export function Developers({ origin }: { origin: string }) {
  const { tr, local } = useLocale()

  return (
    <main className="wrap page docs">
      <h1>{tr('API et MCP')}</h1>
      <p>
        {tr(
          'Consulte les notes de la communauté Watch Peak depuis une application ou un assistant IA. Les notes des plateformes tierces restent sur les fiches du site.',
        )}
      </p>
      <h2>{tr('Poser une question à ton assistant')}</h2>
      <p>{tr('Dans les réglages MCP de ton assistant, ajoute cette adresse comme serveur HTTP.')}</p>
      <code>{origin}/mcp</code>
      <p>
        {tr(
          'Essaie « Quels épisodes de Breaking Bad les membres de Watch Peak préfèrent-ils ? » Ton assistant peut rechercher un titre dans la sélection avec',
        )}{' '}
        <b>find_titles</b> {tr('puis demander ses notes avec')} <b>community_ratings</b>.
      </p>
      <h2>{tr('Intégrer les données')}</h2>
      <p>
        {tr(
          'Ces deux liens renvoient du JSON. Le premier trouve l’identifiant du titre. Le second fournit les moyennes sur 10 et les nombres de votes.',
        )}
      </p>
      {['/v1/titles?q=breaking', '/v1/ratings/series-tt0903747'].map((p) => (
        <a target="_blank" rel="noreferrer" key={p} href={local(p)}>
          <code>GET {p}</code>
        </a>
      ))}
      <p>
        {tr(
          'Une moyenne absente signifie qu’aucun membre n’a encore voté. Accès bêta limité à 60 requêtes par minute par adresse IP.',
        )}
      </p>
      <h2>Studio</h2>
      <p>
        {tr('Historique de la communauté')} · {tr('200 000 requêtes par mois')}
      </p>
      <code>GET /v1/history/series-tt0903747</code>
      <code>Authorization: Bearer wp_…</code>
      <p>
        MCP · <b>community_history</b> · <a href={local('/offres')}>{tr('Offres et tarifs')} ↗</a>
      </p>
    </main>
  )
}
