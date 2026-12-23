import { useLocale } from './Locale.tsx'
import { EpisodeIMDb, Source } from './ui/Source.tsx'
import { useRef, useState, useEffect, type SyntheticEvent, type CSSProperties } from 'react'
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
} from 'lucide-react'
import { keyOf, scoreText, mean, num, type Episode, type Title } from '../shared/model.ts'

import { Button, IconButton, Choice, Segmented, Modal } from './ui/components.tsx'
import { Artwork, EmptyState } from './ui/feedback.tsx'
import { scale, bands } from './ui/scale.ts'
import { points, analyze, code, type Point } from '../shared/analytics.ts'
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
      const below = box.top - topEdge < 170 && innerHeight - box.bottom > box.top - topEdge
      const left = Math.max(121, Math.min(innerWidth - 121, box.left + box.width / 2))
      setTip({ key: keyOf(p), below, left, top: below ? box.bottom + 8 : box.top - 8 })
    }
    return { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide }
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
      {point.imdbVotes && point.scores.IMDb != null ? (
        <span>
          {num(point.imdbVotes)} {tr('votes IMDb')}
        </span>
      ) : null}
      <span>
        {Object.entries(point.scores).map(([k, v]) => (
          <span key={k}>
            <Source name={k} />
            {scoreText(v)}
          </span>
        ))}
      </span>
    </div>
  )
  return { bind, tooltip, hide }
}
function Grid({
  data,
  open,
  flipped,
  compact,
}: {
  data: Point[]
  open: Open
  flipped: boolean
  compact: boolean
}) {
  const { tr } = useLocale()

  const groups = Object.entries(Object.groupBy(data, (p) => p.s))
  const size = Math.max(...data.map((p) => p.e))
  // Some providers use absolute episode numbers. Never allocate a huge run of missing numbers.
  const columns =
    size <= 100
      ? Array.from({ length: size }, (_, i) => i + 1)
      : Array.from(new Set(data.map((p) => p.e))).sort((a, b) => a - b)
  const width = columns.length
  const { bind, tooltip, hide } = useTooltip(data)
  function tile(p: Point | undefined, i: number) {
    const tone = scale(p?.v)
    return p ? (
      <button
        className="tile"
        key={i}
        style={{ background: tone.fill, color: tone.ink }}
        data-empty={p.v == null}
        aria-label={code(p) + ' · ' + p.name + ' · ' + scoreText(p.v)}
        {...bind(p)}
        onClick={() => {
          hide()
          open(p)
        }}
      >
        {scoreText(p.v)}
      </button>
    ) : (
      <span className="blank" key={i} />
    )
  }
  if (compact) {
    return (
      <>
        <div className="seasonBlocks">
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
  if (flipped) {
    const indexed = groups.map(([, row]) => new Map(row!.map((p) => [p.e, p])))
    return (
      <>
        <div className="scroll">
          <div
            className="heat transposed"
            style={{ '--n': groups.length, minWidth: groups.length * 43 + 38 } as CSSProperties}
          >
            <span />
            {groups.map(([s]) => (
              <span key={s}>S{s}</span>
            ))}
            {columns.map((e) => (
              <div className="season" key={e}>
                <strong>E{e}</strong>
                {indexed.map((m, j) => tile(m.get(e), j))}
              </div>
            ))}
            <div className="season">
              <strong>{tr('Moy.')}</strong>
              {groups.map(([s, row]) => {
                const v = mean(row!.flatMap((p) => (p.v == null ? [] : [p.v])))
                return (
                  <b key={s} style={{ color: scale(v).label }}>
                    {scoreText(v)}
                  </b>
                )
              })}
            </div>
          </div>
        </div>
        {tooltip}
        <div className="legendRow">
          <Legend />
        </div>
      </>
    )
  }
  return (
    <>
      <div className="scroll">
        <div
          className="heat"
          style={
            {
              '--n': width,
              minWidth: 'calc(var(--n) * var(--pitch,41px) + var(--axes,104px))',
            } as CSSProperties
          }
        >
          <span />
          {columns.map((i) => (
            <span className="eNum" key={i}>
              E{i}
            </span>
          ))}
          <span className="avgLabel">{tr('Moy.')}</span>
          {groups.map(([s, row]) => {
            const index = new Map(row!.map((p) => [p.e, p]))
            const avg = mean(row!.flatMap((p) => (p.v == null ? [] : [p.v])))
            return (
              <div key={s} className="season">
                <strong title={tr('Saison') + ' ' + s}>S{s}</strong>
                {columns.map((i) => tile(index.get(i), i))}
                <b className="avg" style={{ color: scale(avg).label }}>
                  {scoreText(avg)}
                </b>
              </div>
            )
          })}
        </div>
      </div>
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
  top = false,
  titleId,
}: {
  data: Point[]
  open: Open
  top?: boolean
  titleId: string
}) {
  return (
    <div className={top ? 'leaders' : 'epList'}>
      {data.map((p, i) => (
        <div className="episodeRow" key={keyOf(p)}>
          <button className="ep" onClick={() => open(p)}>
            {top && <em>{i + 1}</em>}
            <Artwork src={p.image} />
            <span>
              <small>{code(p)}</small>
              <b>{p.name}</b>
            </span>
            <strong style={{ color: scale(p.v).label }}>{scoreText(p.v)}</strong>
          </button>
          {!top && <EpisodeIMDb titleId={titleId} episode={p} compact />}
        </div>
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
    const query = matchMedia('(max-width:920px)')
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
  const [source, setSource] = useState(query.get('source') || 'Toutes les sources')
  const [full, setFull] = useState(false)
  const [season, setSeason] = useState(
    query.has('season') ? 'Saison ' + query.get('season') : 'Toutes les saisons',
  )
  const [rank, setRank] = useState('Les mieux notés')
  const start = useRef<HTMLDivElement>(null)
  const all = title.episodes
  const sources = [
    'Toutes les sources',
    ...new Set(
      all
        .flatMap((a) => Object.keys(a.scores))
        .sort((a, b) =>
          a === 'IMDb' && b !== 'IMDb' ? -1 : b === 'IMDb' && a !== 'IMDb' ? 1 : a.localeCompare(b),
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
  const coverage = new Map<string, number>()
  for (const ep of data) {
    const labels = Object.keys(ep.scores)
    if (labels.length) labels.push(sources[0])
    for (const name of labels) coverage.set(name, (coverage.get(name) ?? 0) + 1)
  }
  const stats = analyze(data)
  const compact = !axes && ((small && stats.seasons.length === 1) || data.some((p) => p.e > 24))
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
          <Grid
            data={data}
            key={String(flipped) + String(compact)}
            flipped={flipped}
            compact={compact}
            open={open}
          />
        </>
      ) : view === 'Courbe' ? (
        <Curve data={data} open={open} />
      ) : (
        <EpisodeList data={data} open={open} titleId={title.id} />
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
            <EpisodeList top data={top} open={open} titleId={title.id} />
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
export function Comparisons({ title, rate }: { title: Title; rate: () => void }) {
  const { tr, local } = useLocale()

  const [table, setTable] = useState(false)
  return (
    <>
      <section className="comparisons panel">
        <div className="tools">
          <h2>{tr('Notes par source')}</h2>
          {!!title.ratings.length && (
            <Segmented
              label={tr('Vue par source')}
              value={table ? 'table' : 'chart'}
              onChange={(s) => setTable(s === 'table')}
              options={[
                ['chart', 'Graphique', ChartNoAxesColumn],
                ['table', 'Détail', List],
              ]}
            />
          )}
        </div>
        <SourceStats ratings={title.ratings} />
        {!title.ratings.length && (
          <EmptyState
            kind="votes"
            compact
            title={tr('Aucune note pour ce titre')}
            actions={
              <Button variant="primary" onClick={rate}>
                <Star />
                Donner la première note
              </Button>
            }
          >
            {tr('Aucune note récente disponible. Tu peux noter ce titre sur Watch Peak.')}
          </EmptyState>
        )}
        {title.ratings.map((r) => (
          <a target="_blank" rel="noreferrer" className="compare" href={local(r.url)} key={r.source}>
            <Source name={r.source} />
            {table ? (
              <small>
                {r.via}
                {r.count ? ' · ' + num(r.count) + ' ' + tr('votes') : ''}
              </small>
            ) : (
              <div className="track">
                <div
                  style={{
                    width: r.value * 10 + '%',
                    background: r.positive ? 'var(--quiet)' : scale(r.value).fill,
                  }}
                />
              </div>
            )}
            <b>{r.positive || table ? r.raw : scoreText(r.value) + '/10'}</b>
            <ExternalLink size={15} />
          </a>
        ))}
        {title.ratings.some((r) => r.source === 'AlloCiné presse') && (
          <p>{tr('La note presse AlloCiné est présentée séparément et reste hors du score global.')}</p>
        )}
        {title.ratings.some((r) => r.positive) && (
          <p>{tr('Les pourcentages d’avis positifs sont exclus de la moyenne.')}</p>
        )}
      </section>
      <VoteDistribution ratings={title.ratings} />
    </>
  )
}
