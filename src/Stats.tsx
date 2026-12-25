import { useLocale } from './Locale.tsx'
import { voteText } from '../shared/votes.ts'
import { Source } from './ui/Source.tsx'
import { useState } from 'react'
import { ChartColumnIncreasing, TrendingUp, Layers3, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { analyze, measures, code, type Point } from '../shared/analytics.ts'
import { communityFirst, scoreText, inAverage, type Rating } from '../shared/model.ts'
import { scale, bands } from './ui/scale.ts'
import { Choice } from './ui/components.tsx'

type Stats = ReturnType<typeof analyze>
export function Summary({ stats, total }: { stats: Stats; total: number }) {
  const { tr } = useLocale()

  const { avg, median, good, rated } = stats
  const peak = rated.reduce((n, p) => Math.max(n, p.v), 0)
  return (
    <div className="indicators">
      <div>
        <small>{tr('Moyenne')}</small>
        <b>{scoreText(avg)}</b>
        <span>/10</span>
      </div>
      <div>
        <small>{tr('Médiane')}</small>
        <b>{scoreText(median)}</b>
        <span>/10</span>
      </div>
      <div>
        <small>{tr('Meilleure note')}</small>
        <b style={{ color: scale(peak).label }}>{scoreText(peak)}</b>
        <span>/10</span>
      </div>
      <div>
        <small>{tr('Épisodes ≥ 8')}</small>
        <b>{Math.round((100 * good) / rated.length)} %</b>
        <span>
          {good} {tr('sur')} {rated.length}
        </span>
      </div>
      <div>
        <small>{tr('Épisodes notés')}</small>
        <b>{rated.length}</b>
        <span>/ {total}</span>
      </div>
    </div>
  )
}
function Trend({ row }: { row: Point[] }) {
  const y = (v: number) => 3 + (26 * (10 - v)) / 10
  const x = (i: number) => (row.length > 1 ? 2 + (124 * i) / (row.length - 1) : 64)
  const path = row
    .map((p, i) =>
      p.v === null
        ? ''
        : (row[i - 1]?.v == null || row[i - 1].e !== p.e - 1 ? 'M' : 'L') + x(i) + ',' + y(p.v),
    )
    .join(' ')
  return (
    <svg viewBox="0 0 128 32" width="128" height="32" aria-hidden="true">
      <path d="M2 28H126" stroke="var(--stroke)" />
      <path d={path} fill="none" stroke="var(--primary)" strokeWidth="1.8" strokeLinejoin="round" />
      {row.map(
        (p, i) =>
          p.v !== null &&
          (row.length < 25 || row[i - 1]?.v == null || row[i + 1]?.v == null) && (
            <circle key={i} cx={x(i)} cy={y(p.v)} r="2" fill={scale(p.v).fill} />
          ),
      )}
    </svg>
  )
}
function range(data: Point[]) {
  return code(data[0]) + (data.length > 1 ? ' – E' + data.at(-1)!.e : '')
}
export function StatsPanels({
  stats,
  open,
  season,
}: {
  stats: Stats
  open: (p: Point) => void
  season: (s: string) => void
}) {
  const { tr } = useLocale()

  const [order, setOrder] = useState('Chronologie')
  const { seasons, counts, rated, median, best, trio, trioAvg, rise } = stats
  const max = Math.max(...counts)
  const rows =
    order === 'Chronologie'
      ? seasons
      : [...seasons].sort((a, b) =>
          order === 'Moyenne'
            ? (b.avg ?? -1) - (a.avg ?? -1)
            : (a.deviation ?? 11) - (b.deviation ?? 11),
        )
  return (
    <>
      <div className="insights">
        <section className="panel distribution">
          <h2>
            <ChartColumnIncreasing />
            {tr('Répartition des notes')}
          </h2>
          <div className="hist" role="list">
            {bands
              .map(([min, n, text, color], i) => (
                <div
                  key={n}
                  role="listitem"
                  aria-label={text + ' · ' + counts[i] + ' ' + tr('épisodes')}
                  title={text + ' · ' + Math.round((counts[i] / rated.length) * 100) + ' %'}
                >
                  <span>{counts[i]}</span>
                  <i
                    style={{
                      height: (counts[i] / max) * 96 + 3,
                      background: color,
                      opacity: counts[i] ? 1 : 0.27,
                    }}
                  />
                  <small>{min === 0 ? '<6' : min + '+'}</small>
                </div>
              ))
              .reverse()}
          </div>
          <p>
            {tr('Médiane')} <b>{scoreText(median)}</b> {tr('· Écart-type')}{' '}
            <b>{stats.deviation?.toFixed(2)}</b>
          </p>
        </section>
        <section className="panel highlights">
          <h2>
            <TrendingUp />
            {tr('Temps forts')}
          </h2>
          {trio.length > 0 && (
            <button onClick={() => open(trio[0])}>
              <span>
                {tr('Meilleur trio consécutif')}
                <small>{range(trio)}</small>
              </span>
              <b>{scoreText(trioAvg)}</b>
            </button>
          )}
          {best.length > 0 && (
            <button onClick={() => open(best[0])}>
              <span>
                {tr('Plus longue série à 8 ou plus')}
                <small>{range(best)}</small>
              </span>
              <b>
                {best.length} {tr('ép.')}
              </b>
            </button>
          )}
          {rise && (
            <button onClick={() => open(rise.to)}>
              <span>
                {tr('Plus forte progression')}
                <small>
                  {code(rise.from)} → E{rise.to.e}
                </small>
              </span>
              <b>+{rise.delta.toFixed(2)}</b>
            </button>
          )}
          {!trio.length && !best.length && !rise && (
            <p>
              {tr(
                'Les temps forts apparaissent dès qu’une note atteint 8 ou que plusieurs épisodes consécutifs sont notés.',
              )}
            </p>
          )}
        </section>
      </div>
      {seasons.length > 1 && (
        <section className="panel seasons">
          <div className="tools">
            <h2>
              <Layers3 />
              {tr('Comparatif des saisons')}
            </h2>
            <Choice
              label={tr('Trier les saisons')}
              options={['Chronologie', 'Moyenne', 'Régularité']}
              value={order}
              onChange={setOrder}
            />
          </div>
          <div className="seasonLine labels">
            <span>{tr('Saison')}</span>
            <span>{tr('Notés')}</span>
            <span>{tr('Évolution')}</span>
            <span>{tr('Moyenne')}</span>
            <span>{tr('Écart-type')}</span>
            <span>{tr('Début → fin')}</span>
          </div>
          {rows.map((r) => (
            <button
              key={r.s}
              className="seasonLine"
              onClick={() => season('Saison ' + r.s)}
              aria-label={tr('Filtrer sur la saison') + ' ' + r.s}
            >
              <b>S{r.s}</b>
              <span>
                {r.count} / {r.row.length}
              </span>
              <Trend row={r.row} />
              <b style={{ color: scale(r.avg).label }}>{scoreText(r.avg)}</b>
              <span>{r.deviation?.toFixed(2) ?? '—'}</span>
              <span className={r.delta == null || r.delta === 0 ? '' : r.delta > 0 ? 'gain' : 'loss'}>
                {r.delta == null ? (
                  '—'
                ) : (
                  <>
                    {r.delta > 0 ? <ArrowUpRight /> : r.delta < 0 ? <ArrowDownRight /> : null}
                    {(r.delta > 0 ? '+' : '') + r.delta.toFixed(2)}
                  </>
                )}
              </span>
            </button>
          ))}
          <p>
            {tr(
              'La dernière colonne compare le premier et le dernier épisode répertoriés. Sélectionne une saison pour l’isoler.',
            )}
          </p>
        </section>
      )}
    </>
  )
}
export function SourceStats({ ratings }: { ratings: Rating[] }) {
  const { tr } = useLocale()

  const scores = ratings.filter(inAverage).map((r) => r.value)
  const { avg, median, span, deviation } = measures(scores)
  if (scores.length < 2) return null
  return (
    <div className="indicators sourceStats">
      <div>
        <small>{tr('Moyenne')}</small>
        <b>{scoreText(avg)}</b>
        <span>/10</span>
      </div>
      <div>
        <small>{tr('Médiane')}</small>
        <b>{scoreText(median)}</b>
        <span>/10</span>
      </div>
      <div>
        <small>{tr('Écart max.')}</small>
        <b>{span!.toFixed(2)}</b>
        <span> pts</span>
      </div>
      <div>
        <small>{tr('Écart-type')}</small>
        <b>{deviation!.toFixed(2)}</b>
      </div>
    </div>
  )
}

export function VoteDistribution({ ratings }: { ratings: Rating[] }) {
  const { tr, locale, tag } = useLocale()

  const choices = ratings
    .filter((r) => r.distribution?.length === 10 && r.distribution.some((n) => n > 0))
    .sort((a, b) => communityFirst(a.source, b.source))
  const [source, pick] = useState('')
  const current = choices.find((r) => r.source === source) ?? choices[0]
  if (!current) return null
  const bars = current.distribution!
  const grouped = ['Kitsu', 'Watch Peak'].includes(current.source)
  const label = (i: number) => (grouped && i === 0 ? '<2' : String(i + 1))
  const total = bars.reduce((sum, n) => sum + n, 0)
  const max = Math.max(...bars)
  const high = bars.slice(7).reduce((sum, n) => sum + n, 0)
  return (
    <section className="panel distribution viewerScores">
      <div className="tools">
        <h2>{tr('Répartition des notes')}</h2>
        {choices.length > 1 ? (
          <Choice
            sources
            label={tr('Nombre de notes par source')}
            value={current.source}
            options={choices.map((r) => r.source)}
            onChange={pick}
          />
        ) : (
          <Source name={current.source} />
        )}
      </div>
      <p>
        {tr('Seules les plateformes qui publient le détail des notes apparaissent ici.')}{' '}
        {grouped &&
          tr('Les notes décimales sont regroupées par unité. Par exemple, 8,5 compte dans la barre 8.')}
      </p>
      <div className="hist" role="list">
        {bars.map((n, i) => (
          <div
            key={i}
            role="listitem"
            title={n.toLocaleString(tag) + ' ' + tr('notes sur') + ' ' + total.toLocaleString(tag)}
            aria-label={
              label(i) +
              ' ' +
              tr('sur 10 ·') +
              ' ' +
              n.toLocaleString(tag) +
              ' ' +
              tr(n === 1 ? 'note' : 'notes')
            }
          >
            <span>{Math.round((n / total) * 100)} %</span>
            <i
              style={{
                height: n ? 3 + (n / max) * 98 : 0,
                background: i < 7 ? 'var(--primary)' : scale(i + 1).fill,
              }}
            />
            <small>{label(i)}</small>
          </div>
        ))}
      </div>
      <p>
        {current.count && current.count !== total
          ? total.toLocaleString(tag) + ' ' + tr('notes détaillées')
          : voteText(total, locale)}{' '}
        · {Math.round((high / total) * 100)} {tr('% des spectateurs donnent au moins 8 sur 10.')}
      </p>
    </section>
  )
}
