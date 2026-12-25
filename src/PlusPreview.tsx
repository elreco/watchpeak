import { useState } from 'react'
import { ArrowRight, ChartNoAxesColumn, Rows3 } from 'lucide-react'
import { picks } from '../shared/picks.ts'
import { useLocale } from './Locale.tsx'
import { BrandMark, Segmented } from './ui/components.tsx'
import { Artwork } from './ui/feedback.tsx'
import { scale } from './ui/scale.ts'

// Illustrative votes, never read from a member or mixed with catalogue scores.
// Each row holds counts for ratings 1 through 10. Both views use the same sample.
const sample = [
  ['series-tt0903747', [0, 0, 0, 1, 1, 2, 7, 16, 21, 14]],
  ['series-tt11126994', [0, 0, 0, 0, 1, 1, 4, 7, 4, 1]],
  ['series-tt0944947', [2, 1, 5, 2, 7, 13, 13, 19, 5, 6]],
] as const
const titles = sample
  .map(([id, counts]) => {
    const count = counts.reduce<number>((sum, n) => sum + n, 0)
    const average = counts.reduce<number>((sum, n, i) => sum + n * (i + 1), 0) / count
    return { item: picks.find((item) => item.id === id)!, average, count }
  })
  .sort((a, b) => b.average - a.average)
const distribution = sample[0][1].map((_, i) => sample.reduce((sum, [, row]) => sum + row[i], 0))
const total = distribution.reduce((sum, n) => sum + n, 0)
const max = Math.max(...distribution)

export function PlusPreview() {
  const { tr, local, tag } = useLocale()
  const [view, choose] = useState('distribution')
  const number = new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return (
    <section id="plus-overview" className="homeBlock plusPreview" aria-labelledby="plus-title">
      <div className="plusCopy">
        <div className="plusWordmark">
          <BrandMark />
          Watch Peak <strong>Plus</strong>
        </div>
        <h2 id="plus-title">{tr('Tes notes en chiffres')}</h2>
        <p>{tr('Repère les notes que tu donnes le plus souvent et compare tes moyennes par titre.')}</p>
        <div className="actions">
          <a className="button" data-variant="primary" href={local('/pricing?plan=plus&from=home#plus')}>
            {tr('Découvrir Plus')} <ArrowRight aria-hidden="true" />
          </a>
          <a className="plusCompare" href={local('/pricing#comparison')}>
            {tr('Comparer les offres')}
          </a>
        </div>
      </div>
      <figure className="plusSample">
        <figcaption>
          <Segmented
            label={tr('Aperçu du bilan personnel')}
            value={view}
            onChange={choose}
            options={[
              ['distribution', 'Répartition', ChartNoAxesColumn],
              ['titles', 'Par titre', Rows3],
            ]}
          />
          <small>
            {tr('Exemple')}
            <span>
              {' '}
              · {total} {tr('notes')}
            </span>
          </small>
        </figcaption>
        {view === 'distribution' ? (
          <ol key="distribution" className="plusDistribution" aria-label={tr('Répartition des notes')}>
            {distribution.map((count, i) => (
              <li key={i}>
                <span className="sr-only">
                  {i + 1}/10 · {count} {tr(count === 1 ? 'note' : 'notes')}
                </span>
                <div
                  aria-hidden="true"
                  style={{ height: (count / max) * 100 + '%', backgroundColor: scale(i + 1).fill }}
                >
                  <strong>{count}×</strong>
                </div>
                <small aria-hidden="true">{i + 1}</small>
              </li>
            ))}
          </ol>
        ) : (
          <ol key="titles" className="plusAverages" aria-label={tr('Moyennes par titre')}>
            {titles.map(({ item, average, count }) => (
              <li key={item.id}>
                <Artwork src={item.poster} />
                <div>
                  <b>{item.name}</b>
                  <small>
                    {count} {tr('notes')}
                  </small>
                </div>
                <span className="plusTrack" aria-hidden="true">
                  <i style={{ width: average * 10 + '%', backgroundColor: scale(average).fill }} />
                </span>
                <strong style={{ color: scale(average).label }}>
                  {number.format(average)}
                  <small>/10</small>
                </strong>
              </li>
            ))}
          </ol>
        )}
      </figure>
    </section>
  )
}
