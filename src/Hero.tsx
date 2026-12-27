import { useLocale } from './Locale.tsx'
import { ratingLinks } from '../shared/providerLinks.ts'
import { Source } from './ui/Source.tsx'
import { VoteCount } from './ui/VoteCount.tsx'
import { useState } from 'react'
import {
  Columns2,
  MessageCircle,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Gamepad2,
  Info,
  MonitorPlay,
  Share2,
  RefreshCw,
  Star,
  ArrowUpRight,
} from 'lucide-react'
import {
  aggregate,
  inAverage,
  home,
  scoreText,
  sourceLabel,
  singular,
  titleVotes,
  communityName,
  type Title,
} from '../shared/model.ts'
import { voteText } from '../shared/votes.ts'
import { visit } from './Catalog.tsx'
import { Button, IconButton } from './ui/components.tsx'
import { Artwork } from './ui/feedback.tsx'
import { SaveOffline } from './SaveOffline.tsx'

const featured = [home, 'series-tt11280740', 'movie-tt0816692', 'game-1245620', 'series-tt0944947']
export function Score({ value }: { value: number | null }) {
  const { tr } = useLocale()

  return (
    <span
      className="score"
      aria-label={value === null ? tr('Aucune moyenne') : scoreText(value) + ' ' + tr('sur 10')}
    >
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r="25" stroke="var(--secondary-hover)" />
        {value !== null && (
          <circle
            cx="28"
            cy="28"
            r="25"
            pathLength="100"
            strokeDasharray={value * 10 + ' 100'}
            stroke="var(--primary)"
          />
        )}
      </svg>
      <b>{scoreText(value)}</b>
    </span>
  )
}
export function Hero({
  discuss,
  title,
  selection,
  pending,
  vote,
  saved,
  bookmark,
  rate,
  method,
  refresh,
  share,
}: {
  title: Title
  discuss?: boolean
  selection: Title[]
  pending: boolean
  vote?: number
  saved: boolean
  bookmark: () => void
  rate: () => void
  method: () => void
  refresh?: () => void
  share: () => void
}) {
  const { tr, locale, local } = useLocale()
  const own = title.ratings.find((r) => r.source === communityName)
  const external = ratingLinks(title, locale === 'fr')

  const [unavailable, setUnavailable] = useState(false)
  const index = featured.indexOf(title.id)
  const count = new Set(title.episodes.map((e) => e.s)).size
  const TypeIcon = title.kind === 'game' ? Gamepad2 : title.kind === 'movie' ? Clapperboard : MonitorPlay
  const total = aggregate(title.ratings)
  const sourceCount = title.ratings.filter(inAverage).length
  const showPoster = title.kind !== 'game' && !!title.poster
  return (
    <>
      <aside className="rail" aria-label={tr('Score et sources')}>
        {showPoster && (
          <div className="poster">
            <Artwork src={title.poster} priority />
          </div>
        )}
        <div className="sourceCard">
          <button
            className="metrics"
            onClick={method}
            aria-label={tr('Voir les sources et le calcul des notes')}
          >
            <Score value={total} />
            <span className="overall">
              <b>
                {tr('Score global')} <Info />
              </b>
              <small>
                {sourceCount
                  ? sourceCount + ' ' + tr(sourceCount > 1 ? 'sources' : 'source')
                  : tr('Sans note')}
              </small>
              <VoteCount count={titleVotes(title.ratings)} compact />
            </span>
          </button>
          <div className="metricGroup">
            <div className="metric communityMetric">
              <Source name={communityName} />
              {own ? <VoteCount rating={own} compact /> : <small>{tr('Sans note')}</small>}
              <b aria-label={own ? undefined : tr('Sans note')}>{scoreText(own?.value)}</b>
            </div>
            {title.ratings
              .filter((r) => r.source !== communityName)
              .map((r) => (
                <a
                  href={r.url}
                  key={r.source}
                  target="_blank"
                  rel="noreferrer"
                  className="metric"
                  title={[r.via, voteText(r.count, locale, false, r)].filter(Boolean).join(' · ')}
                >
                  <Source name={r.source} />
                  <VoteCount rating={r} icon compact />
                  <b>{r.positive ? r.raw : scoreText(r.value)}</b>
                </a>
              ))}
            {external.map(({ source, href, search }) => {
              const label =
                tr(search ? 'Rechercher sur' : 'Voir les notes sur') + ' ' + sourceLabel(source)
              return (
                <a
                  className="metric referenceLink"
                  key={source}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  title={label}
                >
                  <Source name={source} />
                  <small>
                    {tr(search ? 'Rechercher' : 'Voir la fiche')} <ArrowUpRight size={14} />
                  </small>
                </a>
              )
            })}
          </div>
          <div className="fresh">
            {discuss && (
              <a href="#discussion" className="socialLink discussJump" aria-label={tr('Discussions')}>
                <MessageCircle />
                <span>{tr('Discussions')}</span>
              </a>
            )}
            {!title.imdbDaily?.personal && <SaveOffline key={title.id} title={title} />}
            <Button
              aria-label={tr('Actualiser les notes')}
              title={tr('Actualiser les notes')}
              variant="ghost"
              size="sm"
              disabled={!refresh}
              busy={pending ? tr('Actualisation…') : undefined}
              onClick={refresh}
            >
              <RefreshCw />
              <span>{tr('Actualiser')}</span>
            </Button>
          </div>
        </div>
      </aside>
      <section className={'hero ' + (title.id === home ? 'breakingBad' : '')}>
        <div className="art" aria-hidden="true">
          {!unavailable && (title.background || title.poster) && (
            <img
              src={title.background || title.poster}
              alt=""
              fetchPriority="high"
              onError={() => setUnavailable(true)}
            />
          )}
        </div>
        <div className="heroContent">
          <div className="summary">
            <div className="meta">
              <span>
                <TypeIcon />
                {tr(singular[title.kind])}
              </span>
              {[
                title.year,
                count ? count + ' ' + tr(count > 1 ? 'saisons' : 'saison') : '',
                count
                  ? title.episodes.length + ' ' + tr(title.episodes.length > 1 ? 'épisodes' : 'épisode')
                  : title.runtime,
              ]
                .filter(Boolean)
                .map((x) => (
                  <span key={x}>{x}</span>
                ))}
            </div>
            <h1 className={title.name.length > 26 ? 'long' : ''}>{title.name}</h1>
            {title.genres.length > 0 && (
              <div className="genres">{title.genres.slice(0, 4).map(tr).join('   ·   ')}</div>
            )}
            <div className="heroActions actions">
              <Button variant="primary" onClick={rate}>
                <Star fill={vote ? 'currentColor' : 'none'} />
                {vote ? tr('Ma note ·') + ' ' + vote : tr('Noter')}
              </Button>
              <Button onClick={bookmark} aria-pressed={saved}>
                {saved ? <Check /> : <Bookmark />}
                {saved ? tr('Dans ma liste') : tr('Ma liste')}
              </Button>
              <a
                className="button duelLink"
                aria-label={tr('Comparer')}
                title={tr('Comparer')}
                href={local('/compare?left=' + title.id)}
              >
                <Columns2 />
                <span>{tr('Comparer')}</span>
              </a>
              {!title.imdbDaily?.personal && (
                <Button className="shareAction" aria-label={tr('Partager')} onClick={share}>
                  <Share2 />
                  <span>{tr('Partager')}</span>
                </Button>
              )}
            </div>
          </div>
          {index >= 0 && (
            <div className="carousel" role="group" aria-label={tr('À la une')}>
              <IconButton
                label={tr('Titre précédent')}
                size="sm"
                onClick={() => visit(featured[(index + featured.length - 1) % featured.length])}
              >
                <ChevronLeft />
              </IconButton>
              {featured.map((f, i) => (
                <button
                  key={f}
                  className="dot"
                  aria-label={
                    tr('Voir') +
                    ' ' +
                    (selection.find((t) => t.id === f)?.name || tr('le titre') + ' ' + (i + 1))
                  }
                  aria-pressed={index === i}
                  onClick={() => visit(f)}
                >
                  <i />
                </button>
              ))}
              <IconButton
                label={tr('Titre suivant')}
                size="sm"
                onClick={() => visit(featured[(index + 1) % featured.length])}
              >
                <ChevronRight />
              </IconButton>
            </div>
          )}
        </div>
      </section>
    </>
  )
}
