import { Score } from './Hero.tsx'
import { PeakRank } from './PeakRank.tsx'
import { PlusPreview } from './PlusPreview.tsx'
import { DuelChart } from './Compare.tsx'
import { duelPath } from '../shared/compare.ts'
import { refreshMs } from '../shared/freshness.ts'
import { useLocale } from './Locale.tsx'
import { useResource } from './useResource.ts'
import { localTitle } from '../shared/locale.ts'
import { rankedTrends, spotlightTrends } from '../shared/trends.ts'
import { allSources } from '../shared/analytics.ts'
import { Source } from './ui/Source.tsx'
import { useRail } from './ui/useRail.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Clapperboard,
  Eye,
  TrendingUp,
} from 'lucide-react'
import {
  aggregate,
  communityName,
  isPress,
  labels,
  scoreText,
  singular,
  type Card,
  type Title,
  type Kind,
} from '../shared/model.ts'
import {
  categoryPath,
  featuredPicks,
  frontIDs,
  shortTitle,
  titlePath,
  type DailyItem,
  type Editorial,
  type Trending,
} from '../shared/pages.ts'
import { useLivePicks } from './Catalog.tsx'
import { observeNearbyPicks } from './loading.ts'
import { Button, IconButton, Choice } from './ui/components.tsx'
import { Artwork } from './ui/feedback.tsx'
import { RatingTile } from './ui/RatingTile.tsx'

type Library = { saved: Card[]; save: (item: Card) => void }
function Mark({ item, saved, save, small = false }: Library & { item: Card; small?: boolean }) {
  const { tr } = useLocale()

  const active = saved.some((t) => t.id === item.id)
  return (
    <IconButton
      size={small ? 'sm' : 'md'}
      aria-pressed={active}
      label={
        (active ? tr('Retirer de ma liste ·') + ' ' : tr('Ajouter à ma liste ·') + ' ') +
        shortTitle(item)
      }
      onClick={() => save(item)}
    >
      {active ? <BookmarkCheck /> : <Bookmark />}
    </IconButton>
  )
}

const intros: Record<string, string> = {
  'movie-tt0816692':
    'Jusqu’où irais-tu pour retrouver les tiens ? Un voyage dans le temps et l’espace signé Christopher Nolan.',
  'series-tt11280740':
    'Une vie au bureau, une autre à la maison. Chez Lumon, aucun souvenir ne franchit la porte.',
  'game-1245620': 'Entre les ruines de l’Entre-terre, chaque chemin mène à une nouvelle épreuve.',
  'series-tt0903747':
    'De professeur de chimie à baron de la drogue, suivez la transformation de Walter White en cinq saisons.',
}
type Slide = DailyItem & Partial<Pick<Title, 'ratings' | 'runtime' | 'genres'>> & { rank?: number }
function previewImage(item: Slide) {
  return (
    item.background?.replace('https://image.tmdb.org/t/p/w1280/', 'https://image.tmdb.org/t/p/w300/') ??
    item.poster
  )
}

// Only the active slide can request original artwork for large displays.
function backdropSet(src?: string) {
  const base = 'https://image.tmdb.org/t/p/w1280/'
  if (!src?.startsWith(base)) return
  return `${src} 1280w, https://image.tmdb.org/t/p/original/${src.slice(base.length)} 1920w`
}

function Spotlight({
  items,
  initial,
  index,
  show,
  ...library
}: Library & { items: Slide[]; initial?: Title; index: number; show: (v: number) => void }) {
  const { tr, local, locale } = useLocale()

  const touch = useRef<{ x: number; y: number } | null>(null)
  const item = items[index] ?? items[0]
  const seeded = item?.rank && initial?.id === item.id ? initial : undefined
  const { data, loading } = useResource<Title>(item?.rank ? '/ui/standing/' + item.id : '', {
    interval: refreshMs,
    delay: 120,
    initial: seeded,
    revalidate: seeded?.cached,
  })
  if (!item) return null
  const details = data ?? seeded ?? item
  const synopsis =
    (locale === 'fr' ? item.synopsis : locale === 'en' ? item.englishSynopsis : undefined) ||
    tr(intros[item.id] ?? '')
  const scores = details.ratings ?? []
  const score = aggregate(scores)
  const ratings = scores.filter((r) => r.source !== communityName && !isPress(r)).slice(0, 4)
  const community = scores.find((r) => r.source === communityName)
  const move = (step: number) => show((index + items.length + step) % items.length)
  const saved = library.saved.some((t) => t.id === item.id)
  return (
    <section
      className="spot"
      aria-label={tr('À la une')}
      aria-roledescription={tr('carrousel')}
      onTouchStart={(e) => {
        const pt = e.touches[0]
        touch.current =
          e.touches.length === 1 && !(e.target as Element).closest('a,button')
            ? { x: pt.clientX, y: pt.clientY }
            : null
      }}
      onTouchEnd={(e) => {
        const start = touch.current
        touch.current = null
        if (!start) return
        const dx = e.changedTouches[0].clientX - start.x
        const dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) > Math.max(52, Math.abs(dy) * 1.6)) move(dx < 0 ? 1 : -1)
      }}
    >
      <div className="spotArt" aria-hidden="true">
        {items.map((t) => (
          <div key={t.id} data-id={t.id} data-active={t.id === item.id}>
            <Artwork
              src={t.id === item.id ? (t.background ?? details.background ?? t.poster) : previewImage(t)}
              srcSet={t.id === item.id ? backdropSet(t.background ?? details.background) : undefined}
              fallback={t.poster}
              priority={t.id === item.id}
            />
          </div>
        ))}
      </div>
      <div className="wrap spotInner">
        <div className="spotStory">
          <div className="spotKicker">
            {item.rank ? (
              <>
                <TrendingUp aria-hidden="true" />
                {tr('Tendances du moment')} · #{item.rank}
              </>
            ) : (
              <>
                <Clapperboard aria-hidden="true" /> {tr('À la une')}
              </>
            )}
          </div>
          <div aria-live="polite" aria-atomic="true">
            <div className="spotCopy" key={item.id}>
              <h2 data-long={shortTitle(item).length > 22} title={shortTitle(item)}>
                {shortTitle(item)}
              </h2>
              <div className="spotMeta">
                {[
                  tr(singular[item.kind]),
                  item.year.replace(/–$/, ''),
                  tr(details.genres?.[0] ?? ''),
                  details.runtime,
                ]
                  .filter(Boolean)
                  .map((text, i) => (
                    <span key={i}>{text}</span>
                  ))}
              </div>
              {synopsis && <p>{synopsis}</p>}
            </div>
          </div>
          <div className="spotScores" aria-busy={loading && !seeded}>
            <span className="spotTotal" title={tr('Score global sur 10')}>
              <span className="sr-only">{tr('Score global')}</span>
              <Score value={score} />
            </span>
            <span className="spotCommunity">
              <Source name={communityName} />
              <b aria-label={community ? undefined : tr('Sans note')}>{scoreText(community?.value)}</b>
            </span>
            {ratings.map((r) => (
              <span key={r.source}>
                <Source name={r.source} />
                <b>{r.positive ? r.raw : scoreText(r.value)}</b>
              </span>
            ))}
          </div>
          <div className="spotActions">
            <a className="button" data-variant="primary" data-size="lg" href={local(titlePath(item))}>
              {tr('Voir les notes')} <ArrowRight />
            </a>
            <Button
              size="lg"
              aria-pressed={saved}
              onClick={() => library.save(item)}
              aria-label={
                (saved ? tr('Retirer de ma liste ·') : tr('Ajouter à ma liste ·')) +
                ' ' +
                shortTitle(item)
              }
            >
              {saved ? <BookmarkCheck /> : <Bookmark />}
              {saved ? tr('Dans ma liste') : tr('Ma liste')}
            </Button>
          </div>
        </div>
        {item.rank && (
          <a className="spotMore" href="#trending">
            <ChevronDown aria-hidden="true" />
            {tr('Toutes les tendances')}
          </a>
        )}
        {items.length > 1 && (
          <div
            className="spotControls"
            role="group"
            aria-label={tr('À la une')}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const idx = (index + items.length + (e.key === 'ArrowRight' ? 1 : -1)) % items.length
              show(idx)
              e.currentTarget
                .querySelectorAll<HTMLButtonElement>('.spotThumb')
                [idx]?.focus({ preventScroll: true })
            }}
          >
            <IconButton label={tr('Titre précédent')} onClick={() => move(-1)}>
              <ChevronLeft />
            </IconButton>
            {items.map((t, i) => (
              <button
                type="button"
                key={t.id}
                className="spotThumb"
                aria-label={tr('Afficher') + ' ' + shortTitle(t)}
                title={shortTitle(t)}
                aria-pressed={item.id === t.id}
                onClick={() => show(i)}
              >
                <Artwork src={previewImage(t)} fallback={t.poster} />
              </button>
            ))}
            <IconButton label={tr('Titre suivant')} onClick={() => move(1)}>
              <ChevronRight />
            </IconButton>
          </div>
        )}
      </div>
    </section>
  )
}

function Rail({
  title,
  toolbar,
  note,
  children,
  layout,
  busy,
  footer,
  all,
  onNearby,
}: {
  title: string
  onNearby?: (ids: string[]) => void
  toolbar?: ReactNode
  note?: string
  children: ReactNode
  layout?: 'wide' | 'peaks'
  busy?: boolean
  footer?: ReactNode
  all?: Kind
}) {
  const { tr, local } = useLocale()

  const ranked = layout === 'peaks'
  const { row, edges, scroll } = useRail(busy)
  useEffect(() => {
    if (row.current && onNearby) return observeNearbyPicks(row.current, onNearby)
  }, [row, onNearby])
  return (
    <section
      id={ranked ? 'top-episodes' : toolbar ? 'trending' : undefined}
      className={'homeBlock' + (toolbar ? ' trendingBlock' : '')}
    >
      <div className="blockTitle">
        <h2>
          {toolbar && <TrendingUp />}
          {title}
        </h2>
        {toolbar}
        {all && (
          <a href={local(categoryPath(all))} className="textLink">
            {tr(ranked ? 'Séries' : 'Tout voir')} <ArrowRight />
          </a>
        )}
        <div className="railActions">
          <IconButton
            size="sm"
            disabled={edges[0]}
            label={title + ' ' + tr('· Précédents')}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            size="sm"
            disabled={edges[1]}
            label={title + ' ' + tr('· Suivants')}
            onClick={() => scroll(1)}
          >
            <ChevronRight />
          </IconButton>
        </div>
      </div>
      {note && <p className="trendNote">{note}</p>}
      <div
        className={'posterStrip' + (layout ? ' ' + layout : '')}
        ref={row}
        aria-busy={busy}
        data-peek={ranked && !(edges[0] && edges[1]) ? (edges[1] ? 'left' : 'right') : undefined}
      >
        {children}
      </div>
      {footer}
    </section>
  )
}
function useTrendFeed(initial?: Trending) {
  const [feed, setFeed] = useState(initial)
  useEffect(() => {
    const controller = new AbortController()
    async function update() {
      if (document.hidden) return
      let next: Trending | undefined
      try {
        const r = await fetch('/ui/trending', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        })
        if (r.ok) next = await r.json()
      } catch {
        /* Keep the last reading through brief network interruptions. */
      }
      if (!controller.signal.aborted) setFeed((old) => next ?? old)
    }
    if (!initial || Date.now() - initial.at > refreshMs) void update()
    const id = setInterval(update, refreshMs)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(id)
      controller.abort()
      document.removeEventListener('visibilitychange', update)
    }
  }, [initial])
  return feed
}

function Trends({ feed, ...library }: Library & { feed?: Trending }) {
  const { tr, local, tag, locale } = useLocale()
  const [provider, setProvider] = useState(allSources)
  const [filter, choose] = useState('Tout')
  const hasTrends = !!(feed?.items.length || feed?.daily?.length)
  useEffect(() => {
    // The rankings can arrive after the initial HTML on a cold start.
    if (hasTrends && location.hash === '#trending') document.getElementById('trending')?.scrollIntoView()
  }, [hasTrends])
  if (!feed || !hasTrends) return null
  const providers = [...(feed.daily?.length ? ['TMDB'] : []), ...(feed.items.length ? ['Trakt'] : [])]
  if (providers.length > 1) providers.unshift(allSources)
  const active = providers.includes(provider) ? provider : providers[0]
  const options = ['Tout', ...new Set(rankedTrends(feed, 'Tout', active).map((t) => labels[t.kind]))]
  const selected = options.includes(filter) ? filter : 'Tout'
  const items = rankedTrends(feed, selected, active).slice(0, 12)
  return (
    <Rail
      key={active + selected}
      title={tr('Tendances du moment')}
      note={tr(
        active === allSources
          ? 'Le top combine les tendances du jour de TMDB et les audiences de Trakt. Les notes de chaque titre sont sur sa fiche.'
          : active === 'Trakt'
            ? 'Titres les plus regardés en ce moment sur Trakt.'
            : 'Classement des tendances du jour sur TMDB.',
      )}
      toolbar={
        <div className="trendFilters">
          {providers.length > 1 ? (
            <Choice
              label={tr('Classement des tendances')}
              renderOption={(name) => (name === allSources ? tr('Top combiné') : <Source name={name} />)}
              options={providers}
              value={active}
              onChange={setProvider}
            />
          ) : (
            <Source name={active} />
          )}
          {options.length > 2 && (
            <Choice
              label={tr('Classement par catégorie')}
              options={options}
              value={selected}
              onChange={choose}
            />
          )}
        </div>
      }
    >
      {items.map((item, i) => (
        <article key={item.id} className="posterTile trendTile">
          <a href={local(titlePath(item))}>
            <div className="trendPoster">
              <span className="sr-only">#{i + 1} </span>
              <PeakRank rank={i + 1} />
              <Artwork src={item.poster} />
            </div>
            <b>{locale === 'fr' ? item.name : item.originalName || item.name}</b>
            <div className="trendMarks">
              {item.charts.map(({ name, rank }) => (
                <span className="trendPlace" key={name} title={name + ' · #' + rank}>
                  <Source name={name} compact />
                  <span>#{rank}</span>
                </span>
              ))}
            </div>
            {active === 'Trakt' && item.watchers && (
              <small>
                <Eye aria-hidden="true" />
                {item.watchers.toLocaleString(tag)}{' '}
                {tr(item.watchers === 1 ? 'spectateur' : 'spectateurs')}
              </small>
            )}
          </a>
          <Mark small item={item} {...library} />
        </article>
      ))}
    </Rail>
  )
}
function Tile({ item, ...library }: Library & { item: Title }) {
  const { tr, local } = useLocale()

  const score = aggregate(item.ratings)
  const steam = item.ratings.find((r) => r.source === 'Steam' && r.positive)
  return (
    <article className="posterTile" data-pick-id={item.id}>
      <a href={local(titlePath(item))}>
        <Artwork src={item.poster} />
        {score !== null && <RatingTile value={score} overlay />}
        <b>{shortTitle(item)}</b>
        <small>
          {steam && score === null
            ? steam.raw + ' ' + tr('d’avis positifs sur Steam')
            : [tr(singular[item.kind]), item.year.slice(0, 4)].filter(Boolean).join(' · ')}
        </small>
      </a>
      <Mark item={item} small {...library} />
    </article>
  )
}
// Keep the two lower carousels independent of the hero and the ranked episodes.
// Scrolling one row must not cancel requests that belong to a different row.
function DiscoveryRail({
  kind,
  items,
  ...library
}: Library & { kind: 'game' | 'anime'; items: Title[] }) {
  const { tr } = useLocale()
  const [nearby, setNearby] = useState<string[]>([])
  const live = useLivePicks(
    'home',
    nearby.length > 0,
    items.filter((t) => t.kind === kind),
    nearby,
  )
  return (
    <Rail
      title={kind === 'game' ? tr('Côté jeux vidéo') : tr('Animés à découvrir')}
      all={kind}
      layout={kind === 'game' ? 'wide' : undefined}
      onNearby={setNearby}
    >
      {live.allItems.map((item) => (
        <Tile key={item.id} item={item} {...library} />
      ))}
    </Rail>
  )
}

const peakLimit = 6

function Peaks({ items, pending }: { items: Title[]; pending: boolean }) {
  const { tr, local } = useLocale()
  const list = items
    .flatMap((t) => (t.peak ? [{ t, peak: t.peak }] : []))
    .sort((a, b) => b.peak.score - a.peak.score)
    .slice(0, peakLimit)
  const expected = pending ? Math.min(peakLimit, items.length) : 0
  if (!list.length && !expected) return null
  return (
    <Rail
      title={tr('Les épisodes les mieux notés')}
      layout="peaks"
      all="series"
      busy={pending && list.length < expected}
      footer={
        <small className="credit">
          {tr('Un épisode en tête par série, ex æquo possibles. TVmaze ·')}{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        </small>
      }
    >
      {list.map(({ t, peak }, i) => {
        const { season, episode, name, image, score, count } = peak
        return (
          <article key={t.id}>
            <a className="peakLink" href={local(titlePath(t) + '?season=' + season)}>
              <span className="sr-only">#{i + 1} </span>
              <PeakRank rank={i + 1} />
              <div className="peakVisual">
                <Artwork src={image || t.background} fallback={peak.thumbnail} />
                <RatingTile value={score} overlay />
                <span className="peakSeries">
                  <span>{shortTitle(t)}</span> · S{season} E{episode}
                </span>
                <b>{name}</b>
                <small>
                  {tr('Sur')} {count} {tr('épisodes notés')} · {peak.sources}{' '}
                  {tr(peak.sources === 1 ? 'source' : 'sources')}
                </small>
              </div>
            </a>
          </article>
        )
      })}
      {Array.from({ length: expected - list.length }, (_, i) => (
        <article key={i} aria-hidden="true">
          <div className="peakLink">
            <PeakRank rank={list.length + i + 1} />
            <div className="peakVisual skeleton" />
          </div>
        </article>
      ))}
    </Rail>
  )
}

function Versus({
  pending,
  items,
  leftId,
  rightId,
  setLeft,
  setRight,
}: {
  items: Title[]
  pending: boolean
  leftId: string
  rightId: string
  setLeft: (id: string) => void
  setRight: (id: string) => void
}) {
  const { tr, local } = useLocale()

  const left = items.find((t) => t.id === leftId)!,
    right = items.find((t) => t.id === rightId)!
  function side(item: Title, other: Title, onChange: (id: string) => void, first: boolean) {
    return (
      <div className="duelSide">
        <a href={local(titlePath(item))}>
          <Artwork key={item.id} src={item.background ?? item.poster} />
          <b>
            {item.name} <ArrowRight />
          </b>
        </a>
        <Choice
          label={first ? tr('Premier titre') : tr('Deuxième titre')}
          value={item.id}
          onChange={onChange}
          renderOption={(id) => items.find((t) => t.id === id)?.name ?? id}
          hint={(id) => tr(singular[items.find((t) => t.id === id)!.kind])}
          options={items.filter((t) => t.id !== other.id).map((t) => t.id)}
        />
      </div>
    )
  }
  return (
    <section className="homeBlock">
      <div className="blockTitle">
        <h2>{tr('Face à face')}</h2>
        <a href={local(duelPath(leftId, rightId))} className="textLink">
          {tr('Comparer jusqu’à 5 titres')} <ArrowRight />
        </a>
      </div>
      <div className="duel">
        <div className="duelPair">
          {side(left, right, setLeft, true)}
          {side(right, left, setRight, false)}
        </div>
        <DuelChart a={left} b={right} pending={pending && !!(left.cached || right.cached)} />
      </div>
    </section>
  )
}

export function Home({
  items: seed,
  trending,
  editorial,
  search,
  saveFailed,
  ...library
}: Library & {
  items: Title[]
  trending?: Trending
  editorial: Editorial
  search: () => void
  saveFailed: boolean
}) {
  const { tr, locale } = useLocale()
  const feed = useTrendFeed(trending)
  const trendingSlides = feed ? spotlightTrends(feed) : []
  const [selectedId, select] = useState('')
  const [left, setLeft] = useState('movie-tt0816692')
  const [right, setRight] = useState('movie-tt15239678')
  const series = Object.keys(editorial.items).filter((k) => k.startsWith('series-'))
  const live = useLivePicks('home', true, seed, [
    ...(trendingSlides.length ? [] : frontIDs),
    left,
    right,
    ...series,
    ...featuredPicks,
  ])
  const items = live.allItems
  // Publish the ranked row together so that cards don't move under a tap as responses arrive.
  const pendingPeaks = series.some(live.waitingFor)
  const find = (ids: string[]) => ids.map((id) => items.find((t) => t.id === id)!).filter(Boolean)
  const slides = trendingSlides.length
    ? trendingSlides.map((card, i) => ({ ...localTitle(card, locale), rank: i + 1 }))
    : find(frontIDs)
  const index = Math.max(
    0,
    slides.findIndex((t) => t.id === selectedId),
  )
  const tiles = (list: Title[]) => list.map((t) => <Tile key={t.id} item={t} {...library} />)
  return (
    <main className="home">
      <h1 className="sr-only">
        {tr('Watch Peak — Notes et classements de séries, films, jeux vidéo et animés')}
      </h1>
      <Spotlight
        index={index}
        show={(i) => select(slides[i].id)}
        items={slides}
        initial={trending?.lead}
        {...library}
      />
      <div className="wrap homeContent">
        <Trends feed={feed} {...library} />
        <Rail title={tr('La sélection Watch Peak')}>{tiles(find(featuredPicks))}</Rail>
        <Peaks
          pending={pendingPeaks}
          items={(pendingPeaks ? seed : items).filter((t) => series.includes(t.id))}
        />
        <Versus
          pending={live.waitingFor(left) || live.waitingFor(right)}
          leftId={left}
          rightId={right}
          setLeft={setLeft}
          setRight={setRight}
          items={items}
        />
        <PlusPreview />
        <DiscoveryRail kind="game" items={items} {...library} />
        <DiscoveryRail kind="anime" items={items} {...library} />
        <section className="discover">
          <div>
            <h2>{tr('Compare les notes de tes titres préférés')}</h2>
            <p>
              {tr(
                'Compare les notes du public par plateforme et découvre les épisodes préférés de la communauté.',
              )}
            </p>
          </div>
          <Button onClick={search} variant="primary">
            <Search />
            {tr('Rechercher un titre')}
          </Button>
        </section>
      </div>
      {saveFailed && (
        <span className="saveIssue" role="alert">
          {tr('Impossible d’enregistrer la liste sur cet appareil.')}
        </span>
      )}
    </main>
  )
}
