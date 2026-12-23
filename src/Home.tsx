import { useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Clapperboard,
  Trophy,
} from 'lucide-react'
import {
  aggregate,
  labels,
  scoreText,
  singular,
  type Card,
  type Title,
  type Kind,
  type Rating,
} from '../shared/model.ts'
import {
  categoryPath,
  featuredPicks,
  frontIDs,
  kinds,
  ordered,
  shortTitle,
  titlePath,
  type Editorial,
} from '../shared/pages.ts'
import { useLivePicks } from './Catalog.tsx'
import { Button, IconButton, Choice, Loader } from './ui/components.tsx'
import { Artwork, EmptyState } from './ui/feedback.tsx'
import { scale } from './ui/scale.ts'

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
function Spotlight({
  items,
  index,
  show,
  ...library
}: Library & { items: Title[]; index: number; show: (v: number) => void }) {
  const { tr, local } = useLocale()

  const item = items[index]
  const score = aggregate(item.ratings)
  const ratings = item.ratings.slice(0, 3)
  const move = (step: number) => show((index + items.length + step) % items.length)
  return (
    <section className="spot" aria-label={tr('À la une')} aria-roledescription={tr('carrousel')}>
      <div className="spotArt" data-id={item.id} key={item.id}>
        <Artwork src={item.background ?? item.poster} priority />
      </div>
      <div className="spotKicker">
        <Clapperboard /> {tr('À la une')}
      </div>
      <div className="spotStory" aria-live="polite">
        <h2>{shortTitle(item)}</h2>
        <div className="spotMeta">
          {[tr(singular[item.kind]), item.year.replace(/–$/, ''), tr(item.genres[0] ?? ''), item.runtime]
            .filter(Boolean)
            .join('  ·  ')}
        </div>
        <p>{tr(intros[item.id])}</p>
        <div className="spotScores">
          {score !== null && (
            <span title={tr('Score global sur 10')} className="spotTotal">
              <b style={{ color: scale(score).label }}>{scoreText(score)}</b>/10
            </span>
          )}
          {ratings.map((r) => (
            <span key={r.source}>
              <Source name={r.source} />
              {r.positive ? r.raw : scoreText(r.value)}
            </span>
          ))}
        </div>
      </div>
      <div className="spotActions">
        <a className="button" data-variant="primary" href={local(titlePath(item))}>
          {tr('Voir les notes')} <ArrowRight />
        </a>
        <Mark item={item} {...library} />
      </div>
      <div className="spotControls">
        {items.map((t, i) => (
          <button
            key={t.id}
            className="dot"
            aria-label={tr('Afficher') + ' ' + shortTitle(t)}
            aria-pressed={index === i}
            onClick={() => show(i)}
          >
            <i />
          </button>
        ))}
        <IconButton size="sm" label={tr('Titre précédent')} onClick={() => move(-1)}>
          <ChevronLeft />
        </IconButton>
        <IconButton size="sm" label={tr('Titre suivant')} onClick={() => move(1)}>
          <ChevronRight />
        </IconButton>
      </div>
    </section>
  )
}

function Leaders({
  items,
  kind,
  pick,
  live,
}: {
  items: Title[]
  kind: Kind
  pick: (k: Kind) => void
  live: ReturnType<typeof useLivePicks>
}) {
  const { tr, local } = useLocale()

  const five = ordered(items, kind).slice(0, 5)
  return (
    <section className="homeLeaders">
      <div className="blockTitle">
        <h2>
          <Trophy /> Top 5
        </h2>
        {!live.complete && five.length > 0 ? (
          <Loader compact label={tr('Actualisation des scores')} />
        ) : null}
        <Choice
          label={tr('Classement par catégorie')}
          options={Object.values(labels)}
          value={labels[kind]}
          onChange={(label) => pick(kinds.find((k) => labels[k] === label)!)}
        />
      </div>
      {five.length ? (
        <ol>
          {five.map((t, i) => {
            const steam = kind === 'game' ? t.ratings.find((r) => r.source === 'Steam') : undefined
            const score = steam?.value ?? aggregate(t.ratings)
            return (
              <li key={t.id}>
                <a href={local(titlePath(t))}>
                  <span className="position">{i + 1}</span>
                  <Artwork src={t.poster} />
                  <span>
                    <b>{shortTitle(t)}</b>
                    <small>
                      {steam ? (
                        <Source name="Steam" />
                      ) : (
                        [t.year.slice(0, 4), tr(t.genres[0] ?? '')].filter(Boolean).join(' · ')
                      )}
                    </small>
                  </span>
                  <strong style={{ color: scale(score).label }}>{steam?.raw ?? scoreText(score)}</strong>
                </a>
              </li>
            )
          })}
        </ol>
      ) : live.complete ? (
        <EmptyState
          kind="rank"
          compact
          title={tr('Classement indisponible')}
          actions={
            <Button size="sm" onClick={live.retry}>
              <RefreshCw /> Réessayer
            </Button>
          }
        >
          {tr('Les sources n’ont renvoyé aucune note.')}
        </EmptyState>
      ) : (
        <Loader label={tr('Calcul du classement…')} />
      )}
      <a className="textLink" href={local(categoryPath(kind, true))}>
        {tr('Tout le classement')} <ArrowRight />
      </a>
    </section>
  )
}

function Rail({
  title,
  children,
  wide = false,
  all,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  all?: Kind
}) {
  const { tr, local } = useLocale()

  const row = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState([true, false])
  useEffect(() => {
    const el = row.current!
    function sync() {
      setEdges([el.scrollLeft < 2, el.scrollLeft + el.clientWidth >= el.scrollWidth - 2])
    }
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    el.addEventListener('scroll', sync)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', sync)
    }
  }, [])
  const scroll = (dir: number) => {
    const el = row.current!
    const stride =
      el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left
    el.scrollBy({ left: dir * stride * Math.max(1, Math.round(el.clientWidth / stride)) })
  }
  return (
    <section className="homeBlock">
      <div className="blockTitle">
        <h2>{title}</h2>
        {all && (
          <a href={local(categoryPath(all))} className="textLink">
            {tr('Tout voir')} <ArrowRight />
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
      <div className={'posterStrip' + (wide ? ' wide' : '')} ref={row}>
        {children}
      </div>
    </section>
  )
}
function Tile({ item, ...library }: Library & { item: Title }) {
  const { tr, local } = useLocale()

  const score = aggregate(item.ratings)
  const steam = item.ratings.find((r) => r.source === 'Steam' && r.positive)
  return (
    <article className="posterTile">
      <a href={local(titlePath(item))}>
        <Artwork src={item.poster} />
        {score !== null && (
          <span className="tileScore" style={{ color: scale(score).label }}>
            {scoreText(score)}
            <span className="sr-only"> {tr('sur 10')}</span>
          </span>
        )}
        <b>{shortTitle(item)}</b>
        <small>
          {steam
            ? steam.raw + ' ' + tr('d’avis positifs sur Steam')
            : [tr(singular[item.kind]), item.year.slice(0, 4)].filter(Boolean).join(' · ')}
        </small>
      </a>
      <Mark item={item} small {...library} />
    </article>
  )
}
function Peaks({ items, editorial }: { items: Title[]; editorial: Editorial }) {
  const { tr, local } = useLocale()

  const list = items.filter((t) => editorial.items[t.id] && t.peak).slice(0, 6)
  if (!list.length) return null
  return (
    <section className="homeBlock">
      <div className="blockTitle">
        <h2>{tr('Les épisodes les mieux notés')}</h2>
        <a className="textLink" href={local(categoryPath('series'))}>
          {tr('Séries')} <ArrowRight />
        </a>
      </div>
      <div className="peaks">
        {list.map((t) => {
          const peak = t.peak
          if (!peak) return null
          const { season, episode, name, image, score, count } = peak
          return (
            <article key={t.id}>
              <a
                className="peakLink"
                href={local(titlePath(t) + '?season=' + season + '&source=TVmaze')}
              >
                <Artwork src={image} />
                <strong style={{ color: scale(score).label }}>{scoreText(score)}</strong>
                <span>
                  {shortTitle(t)} · S{season} E{episode}
                </span>
                <b>{name}</b>
              </a>
              <small>
                {tr('Sur')} {count} {tr('épisodes notés par')}{' '}
                <a href={peak.url}>
                  <Source name="TVmaze" />
                </a>
              </small>
            </article>
          )
        })}
      </div>
      <small className="credit">
        {tr('Un épisode en tête par série, ex æquo possibles. TVmaze ·')}{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
      </small>
    </section>
  )
}

function Bar({ rating }: { rating?: Rating }) {
  return (
    <span className="duelBar">
      <b>{rating ? (rating.positive ? rating.raw : scoreText(rating.value)) : '—'}</b>
      <span>{rating && <i style={{ width: Math.min(100, rating.value * 10) + '%' }} />}</span>
    </span>
  )
}
function Versus({
  films,
  leftId,
  rightId,
  setLeft,
  setRight,
}: {
  films: Title[]
  leftId: string
  rightId: string
  setLeft: (id: string) => void
  setRight: (id: string) => void
}) {
  const { tr, local } = useLocale()

  const left = films.find((t) => t.id === leftId)!,
    right = films.find((t) => t.id === rightId)!
  const a = left,
    b = right
  const rows = Array.from(
    new Map([...a.ratings, ...b.ratings].map((r) => [r.source + !!r.positive, r])).values(),
  ).sort((a, b) => Number(!!a.positive) - Number(!!b.positive))
  function side(item: Title, other: Title, onChange: (id: string) => void, first: boolean) {
    return (
      <div className="duelSide">
        <a href={local(titlePath(item))}>
          <Artwork src={item.background ?? item.poster} />
          <b>
            {item.name} <ArrowRight />
          </b>
        </a>
        <Choice
          label={first ? tr('Premier film') : tr('Second film')}
          value={item.name}
          onChange={(name) => onChange(films.find((t) => t.name === name)!.id)}
          options={films.filter((t) => t.id !== other.id).map((t) => t.name)}
        />
      </div>
    )
  }
  return (
    <section className="homeBlock">
      <div className="blockTitle">
        <h2>{tr('Face à face')}</h2>
        <a href={local(categoryPath('movie'))} className="textLink">
          {tr('Films')} <ArrowRight />
        </a>
      </div>
      <div className="duel">
        <div className="duelPair">
          {side(left, right, setLeft, true)}
          {side(right, left, setRight, false)}
        </div>
        <div className="duelChart">
          <h3>{tr('Les notes par plateforme')}</h3>
          {rows.map((r) => {
            const match = (v: Rating) => v.source === r.source && !!v.positive === !!r.positive
            return (
              <div className="duelRow" key={r.source + !!r.positive}>
                <Bar rating={a.ratings.find(match)} />
                <Source name={r.source} />
                <Bar rating={b.ratings.find(match)} />
              </div>
            )
          })}
          <small>
            {tr(
              'Notes sur 10 et pourcentages d’avis positifs. Un tiret indique une valeur indisponible.',
            )}{' '}
            <a href={local('/methode')}>{tr('Voir la méthode')}</a>
          </small>
        </div>
      </div>
    </section>
  )
}

export function Home({
  items: seed,
  editorial,
  search,
  saveFailed,
  ...library
}: Library & { items: Title[]; editorial: Editorial; search: () => void; saveFailed: boolean }) {
  const { tr, local } = useLocale()

  const [kind, pick] = useState<Kind>('series')
  const [index, show] = useState(0)
  const [left, setLeft] = useState('movie-tt0816692')
  const [right, setRight] = useState('movie-tt15239678')
  const live = useLivePicks(kind, true, seed, [
    frontIDs[index],
    left,
    right,
    ...Object.keys(editorial.items).filter((k) => k.startsWith('series-')),
    ...featuredPicks,
  ])
  const items = live.allItems
  const find = (ids: string[]) => ids.map((id) => items.find((t) => t.id === id)!).filter(Boolean)
  const tiles = (list: Title[]) => list.map((t) => <Tile key={t.id} item={t} {...library} />)
  return (
    <main className="wrap home">
      <h1 className="sr-only">
        {tr('Watch Peak — Notes et classements de séries, films, jeux vidéo et animés')}
      </h1>
      <Spotlight index={index} show={show} items={find(frontIDs)} {...library} />
      <Leaders items={items} kind={kind} pick={pick} live={live} />
      <Rail title={tr('La sélection Watch Peak')}>{tiles(find(featuredPicks))}</Rail>
      <Peaks items={items} editorial={editorial} />
      <Versus
        leftId={left}
        rightId={right}
        setLeft={setLeft}
        setRight={setRight}
        films={items.filter((t) => t.kind === 'movie')}
      />
      <section className="homeUpgrade">
        <div className="upgradeCopy">
          <h2>{tr('Tes notes en chiffres')}</h2>
          <p>
            {tr('Découvre la répartition de tes notes et tes moyennes par titre avec Watch Peak Plus.')}
          </p>
          <div className="actions">
            <a
              className="button"
              data-variant="primary"
              href={local('/offres?plan=plus&from=home#plus')}
            >
              {tr('Découvrir Plus')}
              <ArrowRight />
            </a>
            <a href={local('/offres')}>{tr('Comparer les offres')}</a>
          </div>
        </div>
        <div className="upgradeArt" aria-hidden="true">
          {[14, 21, 32, 28, 47, 38, 61, 83, 56, 96, 79, 67, 86, 57, 38, 49].map((n, i) => (
            <i
              key={i}
              style={{ height: n + '%', background: 'var(--scale-' + (3 + Math.round(n / 24)) + ')' }}
            />
          ))}
        </div>
      </section>
      <Rail title={tr('Côté jeux vidéo')} all="game" wide>
        {tiles(items.filter((t) => t.kind === 'game'))}
      </Rail>
      <Rail title={tr('Animés à découvrir')} all="anime">
        {tiles(items.filter((t) => t.kind === 'anime'))}
      </Rail>
      <section className="discover">
        <div>
          <h2>{tr('Compare les notes de tes titres préférés')}</h2>
          <p>
            {tr('Explore les notes par épisode, les avis de la presse et les votes de la communauté.')}
          </p>
        </div>
        <Button onClick={search} variant="primary">
          <Search />
          {tr('Rechercher un titre')}
        </Button>
      </section>
      {saveFailed && (
        <span className="saveIssue" role="alert">
          {tr('Impossible d’enregistrer la liste sur cet appareil.')}
        </span>
      )}
    </main>
  )
}
