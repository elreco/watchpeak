import { localTitle } from '../shared/locale.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { LocaleContext, useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import {
  currentTitle,
  refreshMs,
  maxAgeMs,
  cacheAge,
  needsObservation,
  episodeCacheTimes,
} from '../shared/freshness.ts'
import { useClock } from './useClock.ts'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Home } from './Home.tsx'
import { Developers } from './Developers.tsx'
import { Commerce } from './Commerce.tsx'
import { Method, Footer, TitleOverview } from './Reference.tsx'
import { categoryPath, type PageData } from '../shared/pages.ts'
import {
  ArrowUpRight,
  Bookmark,
  ChartNoAxesColumn,
  CodeXml,
  Sparkles,
  Compass,
  Info,
  Menu,
  House,
  RefreshCw,
  Search,
  UserRound,
} from 'lucide-react'
import { type Card, type Title, type Episode, keyOf, mergeCommunity, validId } from '../shared/model.ts'
import { Account, Rate, useAccount } from './account.tsx'
import { Charts, Comparisons } from './Charts.tsx'
import { Catalog, Finder, Shelf, navigate } from './Catalog.tsx'
import { Brand, Button, IconButton, Loader, Modal } from './ui/components.tsx'
import { EmptyState, TitleLoading } from './ui/feedback.tsx'
import { Share } from './Share.tsx'
import { Hero } from './Hero.tsx'
import { useResource } from './useResource.ts'

const DesignSystem = lazy(() => import('./DesignSystem.tsx'))
const links = [
  ['/', 'Accueil', House],
  [categoryPath('series'), 'Explorer', Compass],
  [categoryPath('series', true), 'Classements', ChartNoAxesColumn],
  ['/liste', 'Ma liste', Bookmark],
  ['/api', 'API & MCP', CodeXml],
] as const
const storageKey = 'watchpeak.saved.v1'
function initial(): Card[] {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
const screens = {
  search: 'Recherche',
  rate: 'Donner une note',
  user: 'Compte',
  menu: 'Menu',
  method: 'Méthode',
  share: 'Partager',
}
function StickyHeader({ children }: { children: ReactNode }) {
  const start = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(false)
  useEffect(() => {
    if (!start.current || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting))
    observer.observe(start.current)
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <div ref={start} className="navStart" aria-hidden="true" />
      <header className="siteHeader" data-pinned={pinned}>
        {children}
      </header>
    </>
  )
}
function NavigationStatus() {
  const { tr } = useLocale()

  const [pending, setPending] = useState(false)
  useEffect(() => {
    let start: number, stop: number
    function reset() {
      window.clearTimeout(start)
      window.clearTimeout(stop)
      setPending(false)
    }
    function begin() {
      reset()
      start = window.setTimeout(() => setPending(true), 180)
      stop = window.setTimeout(reset, 20000)
    }
    function follow(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
        return
      const a = e.target instanceof Element ? e.target.closest('a') : null
      if (
        !a ||
        a.target ||
        a.hasAttribute('download') ||
        a.origin !== location.origin ||
        (a.pathname === location.pathname && a.search === location.search)
      )
        return
      begin()
    }
    document.addEventListener('click', follow)
    window.addEventListener('wp:navigate', begin)
    window.addEventListener('pageshow', reset)
    window.addEventListener('pagehide', reset)
    return () => {
      reset()
      window.removeEventListener('pageshow', reset)
      window.removeEventListener('pagehide', reset)
      window.removeEventListener('wp:navigate', begin)
      document.removeEventListener('click', follow)
    }
  }, [])
  return pending ? (
    <div className="navProgress">
      <Loader label={tr('Chargement…')} />
    </div>
  ) : null
}
export function App({ page }: { page: PageData }) {
  return (
    <LocaleContext.Provider value={page.locale ?? 'fr'}>
      <Page page={page} />
    </LocaleContext.Provider>
  )
}
function Page({ page }: { page: PageData }) {
  const { tr, local, locale, tag } = useLocale()

  const { path, selection } = page
  const [saved, setSaved] = useState<Card[]>([])
  const [mac, setMac] = useState(false)
  const [returnPath, setReturnPath] = useState('/')
  useEffect(() => {
    setSaved(initial())
    setMac(/Mac|iPhone|iPad/.test(navigator.platform))
  }, [])
  const [saveFailed, setSaveFailed] = useState(false)
  const [screen, setScreen] = useState<keyof typeof screens | null>(null)
  const [episodeKey, setEpisodeKey] = useState<string | null>(null)
  const close = () => {
    setScreen(null)
    if (path === '/auth/callback') location.replace(returnPath)
  }
  const id = path.startsWith('/titre/') ? path.slice(7) : ''
  const detail = useResource<Title>(validId.test(id) ? '/ui/title/' + id : '', 0, refreshMs, page.title)
  const account = useAccount(page, id, detail.revision)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) setScreen('search')
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    if (path !== '/auth/callback' || account.pending) return
    let origin = ''
    try {
      origin = sessionStorage.getItem('wp.origin') ?? ''
      sessionStorage.removeItem('wp.origin')
    } catch {}
    const back = returnPathAfterLogin(origin)
    setReturnPath(back)
    if (account.recovery || account.authIssue || !account.user) setScreen('user')
    else location.replace(back)
  }, [account.user, account.pending, account.recovery, account.authIssue, path])
  const now = useClock()
  const communityAge = now - (account.updatedAt || Date.parse(detail.data?.fetchedAt ?? ''))
  const title = detail.data
    ? mergeCommunity(
        localTitle(currentTitle(detail.data, now), locale),
        communityAge >= maxAgeMs ? [] : account.community,
      )
    : undefined
  const isSaved = saved.some((t) => t.id === id)
  function bookmark(item: Card) {
    const isSaved = saved.some((t) => t.id === item.id)
    const { id, kind, name, year, poster } = item
    const next = isSaved
      ? saved.filter((t) => t.id !== id)
      : [{ id, kind, name, year, poster }, ...saved]
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setSaved(next)
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }
  // Keep the open dialog in sync with the same fresh scores as the chart.
  const episode =
    screen === 'rate' && episodeKey ? title?.episodes.find((e) => keyOf(e) === episodeKey) : null
  function rate(ep: Episode | null) {
    setEpisodeKey(ep ? keyOf(ep) : null)
    setScreen('rate')
  }
  const search = () => setScreen('search')
  const fallback = detail.error || title?.cached
  const vote = account.votes['0x0']
  const daily = title?.imdbDaily
  const runDate =
    daily &&
    new Date(daily.runDate).toLocaleDateString(tag, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
  const cacheLabel = (source: string, time?: number) =>
    daily && source === 'IMDb'
      ? tr('Fichier quotidien') + ' · ' + runDate
      : time === undefined
        ? tr('Âge non communiqué')
        : tr(needsObservation(source) ? 'Relevé de la source' : 'Cache de la source') +
          ' · ' +
          cacheAge(time, now, tag)
  const episodeTimes = screen === 'method' && title ? episodeCacheTimes(title) : []
  const others = selection.filter((p) => p.kind === title?.kind && p.id !== id)
  return (
    <>
      <StickyHeader>
        <div className="wrap headerRow">
          <Brand />
          <nav aria-label={tr('Principal')}>
            {links.map(([href, name, Icon]) => (
              <a
                key={href}
                href={local(href)}
                aria-current={
                  path === href
                    ? 'page'
                    : href !== '/' && path.startsWith(href.split('/').slice(0, 2).join('/') + '/')
                      ? 'location'
                      : undefined
                }
              >
                <Icon />
                {tr(name)}
              </a>
            ))}
          </nav>
          <button className="search" aria-label={tr('Rechercher')} onClick={search}>
            <Search />
            <span>{tr('Rechercher un titre…')}</span>
            <kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <a
            className="upgradeLink"
            aria-current={path === '/offres' ? 'page' : undefined}
            href={local('/offres')}
          >
            <Sparkles />
            <span>{tr('Tarifs')}</span>
          </a>
          <Button className="account" aria-label={tr('Mon compte')} onClick={() => setScreen('user')}>
            {account.user ? (
              account.user.email?.[0].toUpperCase()
            ) : (
              <>
                <UserRound />
                <span>{tr('Connexion')}</span>
              </>
            )}
          </Button>
          <IconButton variant="ghost" label={tr('Menu')} onClick={() => setScreen('menu')}>
            <Menu />
          </IconButton>
        </div>
      </StickyHeader>
      {path === '/' ? (
        <Home
          items={selection}
          editorial={page.editorial!}
          saved={saved}
          save={bookmark}
          search={search}
          saveFailed={saveFailed}
        />
      ) : ['/offres', '/espace', '/vote'].includes(path) ? (
        <Commerce key={path} path={path} account={account} signIn={() => setScreen('user')} />
      ) : path === '/methode' ? (
        <Method />
      ) : path === '/auth/callback' ? (
        <main className="wrap page">
          <Loader label={tr('Retour à Watch Peak…')} />
        </main>
      ) : page.status === 404 ? (
        <main className="wrap page">
          <h1>{tr('Page introuvable')}</h1>
          <p>{tr('Ce lien ne correspond à aucune page de Watch Peak.')}</p>
          <a href={local('/')}>{tr('Retour à l’accueil')}</a>
        </main>
      ) : id && title ? (
        <main className="wrap titlePage">
          <Hero
            key={id}
            title={title}
            now={now}
            selection={selection}
            pending={detail.pending}
            refresh={detail.retry}
            vote={vote}
            saved={isSaved}
            bookmark={() => bookmark(title)}
            rate={() => rate(null)}
            method={() => setScreen('method')}
            share={() => setScreen('share')}
          />
          <div className="details">
            {daily && !daily.personal && (
              <button
                type="button"
                className="dailySource"
                onClick={() => setScreen('method')}
                aria-label={
                  'IMDb · ' +
                  tr('Mise à jour quotidienne') +
                  ' · ' +
                  runDate +
                  ' · ' +
                  tr('Méthode de calcul')
                }
              >
                <Source name="IMDb" />
                <span>{tr('Mise à jour quotidienne')}</span>
                <time dateTime={daily.runDate}>{runDate}</time>
                <Info aria-hidden="true" size={15} />
              </button>
            )}
            {daily?.personal && (
              <div className="dailyFile">
                <Source name="IMDb" />
                <div>
                  <strong>
                    {tr('Fichier quotidien')} · <time dateTime={daily.runDate}>{runDate}</time>
                  </strong>
                  <small>
                    {tr('Usage personnel')} · {tr('Publié le')}{' '}
                    {new Date(daily.publishedAt).toLocaleDateString(tag, {
                      day: 'numeric',
                      month: 'short',
                      timeZone: 'UTC',
                    })}{' '}
                    {new Date(daily.publishedAt).toISOString().slice(11, 16)} UTC
                  </small>
                </div>
                <a
                  href={
                    id.startsWith('series-tt')
                      ? '/api/episodes?id=' + id.split('-')[1]
                      : id.startsWith('movie-tt')
                        ? '/api/ratings?id=' + id.split('-')[1]
                        : '/api/health'
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr('API locale')} <ArrowUpRight size={15} />
                </a>
              </div>
            )}
            {saveFailed && (
              <p role="alert">
                {tr(
                  'Impossible de modifier ta liste. Vérifie que le stockage est autorisé sur ton appareil.',
                )}
              </p>
            )}
            {fallback && (
              <div className="notice" role="status">
                {tr('Notes récentes indisponibles. Métadonnées du')}{' '}
                {new Date(title.fetchedAt).toLocaleDateString(tag, { timeZone: 'UTC' })}.
                <Button
                  size="sm"
                  busy={detail.pending ? tr('Actualisation…') : undefined}
                  onClick={detail.retry}
                >
                  <RefreshCw />
                  {tr('Actualiser')}
                </Button>
              </div>
            )}
            {account.error && (
              <p role="alert">{tr('Les votes communautaires sont temporairement indisponibles.')}</p>
            )}
            {title.episodes.length > 0 ? (
              <Charts key={title.id} title={title} open={rate} queryString={page.query} />
            ) : (
              !detail.pending &&
              ['anime', 'series'].includes(title.kind) && (
                <div className="panel">
                  <EmptyState
                    compact
                    kind="film"
                    title={tr('Épisodes indisponibles')}
                    actions={
                      <Button onClick={detail.retry} size="sm">
                        <RefreshCw />
                        Actualiser
                      </Button>
                    }
                  >
                    {tr('Seules les notes du titre sont disponibles pour le moment.')}
                  </EmptyState>
                </div>
              )
            )}
            <Comparisons title={title} rate={() => rate(null)} />
            <TitleOverview title={title} />
            {others.length > 0 && (
              <section className="also">
                <h2>{tr('À découvrir aussi')}</h2>
                <Shelf items={others.slice(0, 6)} />
              </section>
            )}
          </div>
        </main>
      ) : path === '/design-system' ? (
        <main className="wrap page">
          <Suspense fallback={<Loader label={tr('Ouverture de la bibliothèque…')} />}>
            <DesignSystem />
          </Suspense>
        </main>
      ) : path === '/api' ? (
        <Developers origin={page.origin} />
      ) : id ? (
        detail.pending ? (
          <main>
            <TitleLoading series={!/^(movie|game)-/.test(id)} />
          </main>
        ) : (
          <main className="wrap page">
            <div className="panel">
              <EmptyState
                kind="offline"
                title={tr('Fiche indisponible')}
                actions={
                  <>
                    {validId.test(id) && (
                      <Button variant="primary" onClick={detail.retry}>
                        <RefreshCw />
                        Réessayer
                      </Button>
                    )}
                    <Button onClick={search}>
                      <Search />
                      Rechercher
                    </Button>
                  </>
                }
              >
                {validId.test(id)
                  ? tr('La source ne répond pas ou le titre a été retiré du catalogue.')
                  : tr('Vérifie le lien ou retrouve le titre avec la recherche.')}
              </EmptyState>
            </div>
          </main>
        )
      ) : (
        <Catalog key={path} selection={selection} saved={saved} route={path} />
      )}
      <Footer />
      <NavigationStatus />
      {screen && (
        <Modal close={close} label={tr(screens[screen])} focusInput={screen !== 'rate' || !episodeKey}>
          {screen === 'search' && <Finder selection={selection} pending={false} />}
          {screen === 'user' && (
            <>
              {account.authIssue && !account.user && (
                <p role="alert">
                  {tr('Ce lien est invalide ou a expiré. Demande un nouveau lien de connexion.')}
                </p>
              )}
              <Account account={account} close={close} />
            </>
          )}
          {screen === 'rate' &&
            title &&
            (episode === undefined ? (
              <p role="status">{tr('Sélection indisponible')}</p>
            ) : (
              <Rate title={title} episode={episode} account={account} close={close} />
            ))}
          {screen === 'menu' && (
            <div className="menu">
              {links.map(([link, name, Icon]) => (
                <Button variant="ghost" key={link} onClick={() => navigate(local(link))}>
                  <Icon />
                  {tr(name)}
                </Button>
              ))}
              <Button variant="ghost" onClick={() => navigate(local('/espace'))}>
                <UserRound />
                {tr('Mon espace')}
              </Button>
              <Button variant="primary" onClick={() => navigate(local('/offres'))}>
                <Sparkles />
                {tr('Offres et tarifs')}
              </Button>
            </div>
          )}
          {screen === 'share' && title && !daily?.personal && <Share title={title} />}
          {screen === 'method' && (
            <>
              <h2>{tr('Comment lire les notes ?')}</h2>
              <a href={local('/methode')}>{tr('Consulter la méthode complète')}</a>
              <p>
                {tr(
                  'La moyenne sur 10 donne le même poids à chaque source, y compris à la communauté dès son premier vote. Les pourcentages d’avis positifs restent séparés.',
                )}
              </p>
              <div className="sourceList">
                {title?.ratings.map((r) => (
                  <p className="sourceInfo" key={r.source}>
                    <b>
                      <Source name={r.source} /> · {r.raw}
                    </b>
                    <span>
                      {[
                        r.via === r.source ? '' : r.via,
                        r.count ? r.count.toLocaleString(tag) + ' ' + tr('votes') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {r.source !== 'Watch Peak' && <small>{cacheLabel(r.source, r.cacheAt)}</small>}
                    </span>
                  </p>
                ))}
              </div>
              {title?.ratings.some((r) => r.source === 'AlloCiné presse') && (
                <p>
                  {tr('La note presse AlloCiné est présentée séparément et reste hors du score global.')}
                </p>
              )}
              {!!episodeTimes.length && (
                <>
                  <h3>{tr('Notes par épisode')}</h3>
                  <div className="sourceList">
                    {episodeTimes.map(([source, time]) => (
                      <p className="sourceInfo" key={source}>
                        <Source name={source} />
                        <small>{cacheLabel(source, time)}</small>
                      </p>
                    ))}
                  </div>
                </>
              )}
              {daily ? (
                <p>
                  {tr(
                    'Les notes IMDb proviennent du fichier quotidien. Les autres sources conservent leurs propres délais de mise à jour.',
                  )}{' '}
                  {tr('Publié le')}{' '}
                  <time dateTime={new Date(daily.publishedAt).toISOString()}>
                    {new Date(daily.publishedAt).toLocaleString(tag, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'UTC',
                    })}{' '}
                    UTC
                  </time>
                </p>
              ) : (
                <p>
                  {tr(
                    'L’âge du cache concerne la réponse de la plateforme. Pour les épisodes, on indique la plus ancienne réponse utilisée. Les réponses datées d’une heure ou plus sont exclues.',
                  )}
                </p>
              )}
              <p>
                {tr(
                  'Pour les épisodes, la grille utilise les notes disponibles de chaque épisode. « Moy. » donne la moyenne de la saison. Les statistiques suivent tes filtres et ignorent les épisodes sans note. L’écart-type mesure la dispersion des notes autour de leur moyenne. Plus il est petit, plus les notes sont régulières. Un tiret indique une note manquante. Les cases vides ne correspondent à aucun épisode.',
                )}
              </p>
              {daily ? (
                <p lang="en">
                  Information courtesy of <a href="https://www.imdb.com/">IMDb</a>{' '}
                  (https://www.imdb.com). Used with permission.
                </p>
              ) : (
                <p>
                  {tr(
                    'Watch Peak interroge les sources toutes les deux minutes sur une fiche ouverte. Les fournisseurs ont leur propre délai de mise à jour. Les relevés historiques sont exclus.',
                  )}{' '}
                  {tr('TVmaze peut conserver une réponse jusqu’à une heure.')}
                </p>
              )}
              <p>
                {tr('Les données de')}{' '}
                <a href="https://www.tvmaze.com/api">
                  <Source name="TVmaze" />
                </a>{' '}
                {tr('sont utilisées sous licence')}{' '}
                <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA</a>.
              </p>
              <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
