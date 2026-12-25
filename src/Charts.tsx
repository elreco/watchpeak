import { useLocale } from './Locale.tsx'
import { HeatViewport } from './HeatViewport.tsx'
import { episodeColumns } from './heatmap.ts'
import { VoteCount } from './ui/VoteCount.tsx'
import { Source } from './ui/Source.tsx'
import {
  useRef,
  useState,
  useEffect,
  type SyntheticEvent,
  type PointerEvent,
  type FocusEvent,
} from 'react'
import {
  ChartNoAxesCombined,
  ArrowRightLeft,
  ChartNoAxesColumn,
  Grid2X2,
  List,
  Maximize2,
  Minimize2,
  Star,
  ExternalLink,
  Trophy,
  UsersRound,
} from 'lucide-react'
import {
  keyOf,
  scoreText,
  scoreSources,
  mean,
  communityFirst,
  communityName,
  episodeVotes,
  validCount,
  isPress,
  type Episode,
  type Title,
} from '../shared/model.ts'

import { Button, IconButton, Choice, Segmented, Modal } from './ui/components.tsx'
import { Artwork, EmptyState } from './ui/feedback.tsx'
import { scale, bands } from './ui/scale.ts'
import { allSources, episodeCoverage, points, analyze, code, type Point } from '../shared/analytics.ts'
import { StatsPanels, Summary, SourceStats, VoteDistribution } from './Stats.tsx'
type Open = (ep: Episode) => void

export function Legend() {
  const { tr } = useLocale()

  return (
    <div className="legend" aria-label={tr('Échelle des notes')}>
      {bands.map(([v, , t]) => (
        <span key={v}>
          <i style={{ background: scale(v).fill }} />
          {t}
        </span>
      ))}
    </div>
  )
}
function useTooltip(data: Point[]) {
  const { tr } = useLocale()

  const [tip, setTip] = useState<{ key: string; left: number; top: number; below: boolean }>()
  const hide = () => setTip(undefined)
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setTip(undefined)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [])
  function bind(p: Point) {
    const show = (event: SyntheticEvent<HTMLButtonElement>) => {
      const box = event.currentTarget.getBoundingClientRect()
      const topEdge = event.currentTarget.closest('dialog')
        ? 0
        : (document.querySelector('.siteHeader')?.getBoundingClientRect().bottom ?? 0)
      const below = box.top - topEdge < 245 && innerHeight - box.bottom > box.top - topEdge
      const left = Math.max(136, Math.min(innerWidth - 136, box.left + box.width / 2))
      setTip({ key: keyOf(p), below, left, top: below ? box.bottom + 8 : box.top - 8 })
    }
    return {
      onPointerEnter(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType === 'mouse') show(event)
      },
      onPointerLeave: hide,
      onFocus(event: FocusEvent<HTMLButtonElement>) {
        if (event.currentTarget.matches(':focus-visible')) show(event)
      },
      onBlur: hide,
    }
  }
  const point = tip && data.find((p) => keyOf(p) === tip.key)
  const tooltip = tip && point && (
    <div
      className="chartTip"
      aria-hidden="true"
      data-below={tip.below}
      style={{ left: tip.left, top: tip.top }}
    >
      <small>
        {code(point)} · {point.v == null ? tr('Sans note') : scoreText(point.v) + '/10'}
      </small>
      <b>{point.name}</b>
      <span>
        {scoreSources(point.scores).map(([k, v]) => (
          <span key={k} data-community={k === communityName}>
            <Source name={k} />
            <VoteCount count={episodeVotes(point, k)} compact icon />
            <strong>{scoreText(v)}</strong>
          </span>
        ))}
      </span>
    </div>
  )
  return { bind, tooltip, hide, active: point }
}
function Grid({
  data,
  open,
  orientation,
  compact,
}: {
  data: Point[]
  open: Open
  orientation: string | null
  compact: boolean
}) {
  const { tr } = useLocale()

  const groups = Object.entries(Object.groupBy(data, (p) => p.s))
  const { bind, tooltip, hide, active } = useTooltip(data)
  function tile(p: Point | undefined, i: number) {
    const tone = scale(p?.v)
    return p ? (
      <button
        className="ratingTile tile"
        key={i}
        style={{ backgroundColor: tone.fill, color: tone.ink }}
        data-empty={p.v == null}
        aria-label={code(p) + ' · ' + p.name + ' · ' + (p.v == null ? tr('Sans note') : scoreText(p.v))}
        {...bind(p)}
        onClick={() => {
          hide()
          open(p)
        }}
      >
        <span>{scoreText(p.v)}</span>
      </button>
    ) : (
      <span className="ratingTile blank" key={i} />
    )
  }
  if (compact) {
    return (
      <>
        <div className="seasonBlocks" role="region" aria-label={tr('Grille par saison')} tabIndex={0}>
          {groups.map(([s, row]) => (
            <div key={s}>
              <div className="seasonLabel">
                {tr('Saison')} {s}{' '}
                <small>
                  {tr('Moy.')} {scoreText(mean(row!.flatMap((p) => (p.v == null ? [] : [p.v]))))}
                </small>
              </div>
              <div className="singleHeat">
                {row!.map((p) => (
                  <div key={p.e}>
                    <small>E{p.e}</small>
                    {tile(p, p.e)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        {tooltip}
        <Legend />
      </>
    )
  }
  const columns = episodeColumns(data.map((p) => p.e))
  return (
    <>
      <HeatViewport seasons={groups.map(([s]) => s)} episodes={columns} orientation={orientation}>
        {columns.map((i) => (
          <span className="eNum" key={i} data-active={active?.e === i}>
            E{i}
          </span>
        ))}
        <span className="avgLabel">{tr('Moy.')}</span>
        {groups.map(([s, row]) => {
          const index = new Map(row!.map((p) => [p.e, p]))
          const avg = mean(row!.flatMap((p) => (p.v == null ? [] : [p.v])))
          return (
            <div key={s} className="season">
              <strong title={tr('Saison') + ' ' + s} data-active={active?.s === Number(s)}>
                S{s}
              </strong>
              {columns.map((i) => tile(index.get(i), i))}
              <b className="avg" style={{ color: scale(avg).label }}>
                {scoreText(avg)}
              </b>
            </div>
          )
        })}
      </HeatViewport>
      {tooltip}
      <div className="legendRow">
        <Legend />
      </div>
    </>
  )
}
function Curve({ data, open }: { data: Point[]; open: Open }) {
  const { bind, tooltip, hide } = useTooltip(data)
  const max = Math.max(1, data.length - 1)
  const low = Math.min(6, Math.floor(Math.min(...data.map((p) => p.v ?? 10))))
  const x = (i: number) => (1000 * i) / max,
    y = (v: number) => (200 * (10 - v)) / (10 - low)
  const path = data
    .map((p, i) =>
      p.v == null
        ? ''
        : (data[i - 1]?.v == null || data[i - 1].s !== p.s || data[i - 1].e !== p.e - 1 ? 'M' : 'L') +
          x(i) +
          ',' +
          y(p.v),
    )
    .join(' ')
  return (
    <>
      <div className="scroll">
        <div className="curve" style={{ minWidth: data.length * 15 }}>
          {[10, (low + 10) / 2, low].map((n) => (
            <div key={n} className="line" style={{ top: y(n) / 2 + '%' }}>
              <span>{n}</span>
            </div>
          ))}
          <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
            <path
              d={path}
              fill="none"
              stroke="var(--scale-5)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {data.map(
            (p, i) =>
              p.v != null && (
                <button
                  key={keyOf(p)}
                  aria-label={code(p) + ' ' + p.name + ' ' + scoreText(p.v)}
                  className="point"
                  style={{ left: x(i) / 10 + '%', top: y(p.v) / 2 + '%', background: scale(p.v).fill }}
                  {...bind(p)}
                  onClick={() => {
                    hide()
                    open(p)
                  }}
                />
              ),
          )}
          {data.map(
            (p, i) =>
              p.s !== data[i - 1]?.s && (
                <span key={i} className="axis" style={{ left: x(i) / 10 + '%' }}>
                  S{p.s}
                </span>
              ),
          )}
        </div>
      </div>
      {tooltip}
      <Legend />
    </>
  )
}
function EpisodeList({
  data,
  open,
  source,
  top = false,
}: {
  data: Point[]
  open: Open
  source?: string
  top?: boolean
}) {
  return (
    <div className={top ? 'leaders' : 'epList'}>
      {data.map((p, i) => (
        <button className="ep" key={keyOf(p)} onClick={() => open(p)}>
          {top && <em>{i + 1}</em>}
          <Artwork src={p.image} />
          <span>
            <small className="episodeMeta">
              {code(p)} <VoteCount count={episodeVotes(p, source)} icon compact />
            </small>
            <b>{p.name}</b>
          </span>
          <strong style={{ color: scale(p.v).label }}>{scoreText(p.v)}</strong>
        </button>
      ))}
    </div>
  )
}
export function Charts({ title, open, queryString }: { title: Title; open: Open; queryString: string }) {
  const { tr } = useLocale()

  const query = new URLSearchParams(queryString)
  const [view, setView] = useState(
    query.get('view') === 'list' ? 'Liste' : query.get('view') === 'curve' ? 'Courbe' : 'Grille',
  )
  function changeView(next: string) {
    setView(next)
    const params = new URLSearchParams(location.search)
    if (next === 'Grille') params.delete('view')
    else params.set('view', next === 'Liste' ? 'list' : 'curve')
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''))
  }
  const [small, setSmall] = useState(false)
  useEffect(() => {
    const query = matchMedia('(max-width: 600px), (max-width: 920px) and (min-height: 481px)')
    const resize = () => setSmall(query.matches)
    resize()
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])
  const [axes, setAxes] = useState(query.get('axes'))
  const flipped = axes ? axes === 'seasons' : small
  function transpose() {
    const next = flipped && !compact ? 'episodes' : 'seasons'
    setAxes(next)
    const params = new URLSearchParams(location.search)
    params.set('axes', next)
    history.replaceState(null, '', location.pathname + '?' + params)
  }
  const [source, setSource] = useState(query.get('source') || allSources)
  const [full, setFull] = useState(false)
  const [season, setSeason] = useState(
    query.has('season') ? 'Saison ' + query.get('season') : 'Toutes les saisons',
  )
  const [rank, setRank] = useState('Les mieux notés')
  const start = useRef<HTMLDivElement>(null)
  const all = title.episodes
  const sources = [
    allSources,
    ...new Set(
      [...all.flatMap((a) => Object.keys(a.scores)), 'Watch Peak'].sort(
        (a, b) => communityFirst(a, b) || a.localeCompare(b),
      ),
    ),
  ]
  const chosen = sources.includes(source) ? source : sources[0]
  const seasons = ['Toutes les saisons', ...new Set(all.map((a) => 'Saison ' + a.s))]
  const chosenSeason = seasons.includes(season) ? season : seasons[0]
  const data = points(
    all,
    chosen === sources[0] ? undefined : chosen,
    chosenSeason === seasons[0] ? undefined : Number(chosenSeason.slice(7)),
  )
  const bySeason = Object.groupBy(all, (a) => 'Saison ' + a.s)
  const coverage = episodeCoverage(data)
  const stats = analyze(data)
  const compact = !axes && (stats.seasons.length === 1 || data.some((p) => p.e > 24))
  const top = [...stats.rated]
    .sort((a, b) => (rank === 'Les mieux notés' ? b.v - a.v : a.v - b.v))
    .slice(0, 3)
  function change(filter: 'season' | 'source', value: string) {
    const params = new URLSearchParams(location.search)
    if (filter === 'season') setSeason(value)
    else setSource(value)
    if (filter !== 'source' && chosen !== source) {
      setSource(chosen)
      params.delete('source')
    }
    if (filter !== 'season' && chosenSeason !== season) {
      setSeason(chosenSeason)
      params.delete('season')
    }
    if ([seasons[0], sources[0]].includes(value)) params.delete(filter)
    else params.set(filter, filter === 'season' ? value.slice(7) : value)
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''))
  }
  const body = (expanded: boolean) => (
    <figure className="panel chart" data-picture aria-label={tr('Notes sur dix par saison et épisode')}>
      <div className="tools">
        <h2>{tr('Notes par épisode')}</h2>
        <div className="actions">
          <Segmented
            label={tr('Vue des épisodes')}
            value={view}
            onChange={changeView}
            options={[
              ['Grille', 'Grille', Grid2X2],
              ['Courbe', 'Courbe', ChartNoAxesCombined],
              ['Liste', 'Liste', List],
            ]}
          />
          <Choice
            shortValue={chosenSeason === seasons[0] ? tr('Saisons') : undefined}
            label={tr('Saison')}
            hint={(v) => (bySeason[v]?.length ?? all.length) + ' ' + tr('ép.')}
            value={chosenSeason}
            options={seasons}
            onChange={(v) => change('season', v)}
          />
          <Choice
            shortValue={chosen === sources[0] ? tr('Sources') : undefined}
            sources
            label={tr('Source des notes')}
            hint={(v) => (coverage.get(v) ?? 0) + ' / ' + data.length}
            options={sources}
            value={chosen}
            onChange={(v) => change('source', v)}
          />
          <div className="gridActions">
            {view === 'Grille' && (
              <IconButton
                size="sm"
                label={tr('Inverser les axes')}
                aria-pressed={flipped && !compact}
                title={
                  flipped && !compact
                    ? tr('Afficher les épisodes en colonnes')
                    : tr('Afficher les saisons en colonnes')
                }
                onClick={transpose}
              >
                <ArrowRightLeft />
              </IconButton>
            )}
            <IconButton
              size="sm"
              label={expanded ? tr('Réduire') : tr('Agrandir')}
              onClick={() => setFull(!expanded)}
            >
              {expanded ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          </div>
        </div>
      </div>
      {(source !== chosen || season !== chosenSeason) && (
        <p className="unratedHint" role="status">
          {tr('Le filtre demandé est indisponible. Les statistiques utilisent les filtres affichés.')}
        </p>
      )}
      {top.length > 0 && <Summary stats={stats} total={data.length} />}
      {view !== 'Courbe' && !top.length && (
        <p className="unratedHint" role="status">
          {tr('Aucune note disponible pour ces épisodes. Sélectionne un épisode pour donner ton avis.')}
        </p>
      )}
      {view === 'Courbe' && !top.length ? (
        <EmptyState
          compact
          kind="rank"
          title={tr('Pas de courbe pour le moment')}
          actions={<Button onClick={() => setView('Grille')}>{tr('Voir les épisodes')}</Button>}
        >
          {tr(
            'Il faut au moins une note pour tracer la courbe. Sélectionne un épisode dans la grille pour le noter.',
          )}
        </EmptyState>
      ) : view === 'Grille' ? (
        <>
          <span className="sr-only" role="status">
            {compact
              ? tr('Grille par saison')
              : flipped
                ? tr('Saisons en colonnes, épisodes en lignes')
                : tr('Épisodes en colonnes, saisons en lignes')}
          </span>
          <Grid data={data} orientation={axes} compact={compact} open={open} />
        </>
      ) : view === 'Courbe' ? (
        <Curve data={data} open={open} />
      ) : (
        <EpisodeList source={chosen === allSources ? undefined : chosen} data={data} open={open} />
      )}
    </figure>
  )
  return (
    <>
      <div className="chartStart" id="episodes" ref={start}>
        {body(false)}
      </div>
      {full && (
        <Modal close={() => setFull(false)} label={tr('Vue agrandie')} wide>
          {body(true)}
        </Modal>
      )}
      {top.length > 0 && (
        <>
          <section className="best">
            <div className="tools">
              <h2>
                <Trophy />
                {tr('Classement des épisodes')}
              </h2>
              <Choice
                label={tr('Classement')}
                options={['Les mieux notés', 'Les moins bien notés']}
                value={rank}
                onChange={setRank}
              />
            </div>
            <EpisodeList
              source={chosen === allSources ? undefined : chosen}
              top
              data={top}
              open={open}
            />
          </section>
          <StatsPanels
            stats={stats}
            open={open}
            season={(value) => {
              change('season', value)
              start.current?.scrollIntoView({ block: 'start' })
            }}
          />
        </>
      )}
    </>
  )
}
export function Comparisons({ title, rate, vote }: { title: Title; rate: () => void; vote?: number }) {
  const { tr, tag } = useLocale()
  const [view, setView] = useState('notes')
  const own = title.ratings.find((r) => r.source === communityName)
  const others = title.ratings.filter((r) => r.source !== communityName)
  const volumes = view === 'votes'
  const max = Math.max(1, ...title.ratings.map((r) => r.count ?? 0))
  return (
    <>
      <section className="comparisons panel" data-mode={view}>
        <div className="tools">
          <h2>{tr('Notes par source')}</h2>
          {!!others.length && (
            <Segmented
              label={tr('Vue par source')}
              value={view}
              onChange={setView}
              options={[
                ['notes', 'Moyenne', ChartNoAxesColumn],
                ['votes', 'Nombre de notes', UsersRound],
                ['table', 'Détail', List],
              ]}
            />
          )}
        </div>
        <SourceStats ratings={title.ratings} />
        <div className="communityComparison" data-community="true">
          <div className="sourceLabel">
            <Source name={communityName} />
            {own ? (
              volumes ? (
                <span>{scoreText(own.value)}/10</span>
              ) : (
                <VoteCount rating={own} />
              )
            ) : (
              <span>{tr('Sans note')}</span>
            )}
          </div>
          <b>
            {volumes ? (own?.count ?? 0).toLocaleString(tag) : scoreText(own?.value)}
            {own && !volumes && <span>/10</span>}
          </b>
          <Button size="sm" onClick={rate}>
            <Star fill={vote ? 'currentColor' : 'none'} />
            {vote ? tr('Modifier ma note') : tr('Noter')}
          </Button>
        </div>
        {others.map((r) => (
          <a target="_blank" rel="noopener noreferrer" className="compare" href={r.url} key={r.source}>
            <div className="sourceLabel">
              <Source name={r.source} />
              {volumes ? (
                <span>{r.positive ? r.raw : scoreText(r.value) + '/10'}</span>
              ) : validCount(r.count) ? (
                <VoteCount rating={r} />
              ) : (
                <span>{tr('Total indisponible')}</span>
              )}
            </div>
            {view === 'table' ? (
              <span className="providerVia">{r.via === r.source ? '' : r.via}</span>
            ) : (
              <div className="track" aria-hidden="true">
                {(!volumes || validCount(r.count)) && (
                  <div
                    style={{
                      width: (volumes ? (100 * r.count!) / max : r.value * 10) + '%',
                      background: volumes
                        ? 'var(--primary)'
                        : r.positive
                          ? 'var(--quiet)'
                          : scale(r.value).fill,
                    }}
                  />
                )}
              </div>
            )}
            <b key={view}>
              {volumes
                ? validCount(r.count)
                  ? r.count.toLocaleString(tag)
                  : '—'
                : r.positive || view === 'table'
                  ? r.raw
                  : scoreText(r.value) + '/10'}
            </b>
            <ExternalLink size={15} />
          </a>
        ))}
        <p>
          {tr(
            'Une personne peut noter le même titre sur plusieurs plateformes. Chaque note compte dans le total.',
          )}
        </p>
        {title.ratings.some(isPress) && (
          <p>
            {tr('Les notes de la presse sont affichées séparément et restent hors du score global.')}
          </p>
        )}
        {title.ratings.some((r) => r.positive) && (
          <p>{tr('Les pourcentages d’avis positifs sont exclus de la moyenne.')}</p>
        )}
      </section>
      <VoteDistribution key={title.id} ratings={title.ratings} />
    </>
  )
}
