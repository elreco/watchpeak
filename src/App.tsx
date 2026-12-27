import { localTitle } from '../shared/locale.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { LocaleContext, useLocale } from './Locale.tsx'
import { voteText } from '../shared/votes.ts'
import { Source } from './ui/Source.tsx'
import { currentTitle } from '../shared/freshness.ts'
import { useClock } from './useClock.ts'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Community, MemberSearch } from './Community.tsx'
import { Discussion } from './Discussion.tsx'
import { isSocialPath } from '../shared/social.ts'
import { Home } from './Home.tsx'
import { Compare } from './Compare.tsx'
import { Developers } from './Developers.tsx'
import { Commerce } from './Commerce.tsx'
import { Cast, Filmography, ReferenceTitle } from './People.tsx'
import { Method, Footer, TitleOverview } from './Reference.tsx'
import { type PageData, titleIdFromPath } from '../shared/pages.ts'
import { ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import { SiteHeader } from './SiteHeader.tsx'
import { Install } from './Install.tsx'
import { type Episode, keyOf, mergeCommunity } from '../shared/model.ts'
import { ListStatus, WatchlistPage } from './WatchlistPage.tsx'
import { Account, Rate, useAccount, profileInitial } from './account.tsx'
import { Charts, Comparisons } from './Charts.tsx'
import { Catalog, Finder, Shelf } from './Catalog.tsx'
import { Button, Loader, Modal, Segmented } from './ui/components.tsx'
import { EmptyState, PanelLoading, TitleLoading } from './ui/feedback.tsx'
import { WhereToWatch } from './WhereToWatch.tsx'
import { Hero } from './Hero.tsx'
import { useTitle } from './useResource.ts'

const Share = lazy(() => import('./Share.tsx').then((m) => ({ default: m.Share })))
const ReelStudio = lazy(() => import('./ReelStudio.tsx'))
const DesignSystem = lazy(() => import('./DesignSystem.tsx'))
const screens = {
  search: 'Recherche',
  add: 'Ajouter un titre',
  rate: 'Donner une note',
  user: 'Compte',
  method: 'Méthode',
  share: 'Partager',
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
      start = window.setTimeout(() => setPending(true), 220)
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
    <div className="navProgress" role="progressbar" aria-label={tr('Chargement…')} />
  ) : null
}
export function App({ page }: { page: PageData }) {
  return (
    <LocaleContext.Provider value={page.locale ?? 'en'}>
      <Page page={page} />
    </LocaleContext.Provider>
  )
}
function Page({ page }: { page: PageData }) {
  const { tr, local, locale } = useLocale()

  const { path, selection } = page
  const [returnPath, setReturnPath] = useState('/')
  const [screen, setScreen] = useState<keyof typeof screens | null>(null)
  const [episodeKey, setEpisodeKey] = useState<string | null>(null)
  const close = () => {
    setScreen(null)
    if (path === '/auth/callback') location.replace(returnPath)
  }
  const id = titleIdFromPath(path)
  const detail = useTitle(id, page.title)
  const account = useAccount(page, id, detail.revision, screen === 'user' || screen === 'add')
  const { items: saved, toggle: bookmark, phase } = account.list
  const saveFailed = phase === 'failed'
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
  const title = detail.data
    ? mergeCommunity(localTitle(currentTitle(detail.data, now), locale), account.community)
    : undefined
  const isSaved = saved.some((t) => t.id === id)
  // Keep the open dialog in sync with the same fresh scores as the chart.
  const episode =
    screen === 'rate' && episodeKey ? title?.episodes.find((e) => keyOf(e) === episodeKey) : null
  function rate(ep: Episode | null) {
    setEpisodeKey(ep ? keyOf(ep) : null)
    setScreen('rate')
  }
  const [lookup, setLookup] = useState('titles')
  const search = () => {
    setLookup('titles')
    setScreen('search')
  }
  const signIn = () => setScreen('user')
  const resolving = title?.cached && detail.refreshing && !detail.revision
  const fallback = detail.error || (title?.cached && !resolving)
  const vote = account.votes['0x0']
  const daily = title?.imdbDaily
  const others = selection.filter((p) => p.kind === title?.kind && p.id !== id)
  return (
    <>
      <SiteHeader
        path={path}
        kind={title?.kind}
        resolving={account.authPending}
        portrait={account.portrait}
        initial={account.user ? profileInitial(account.user) : undefined}
        search={search}
        account={() => setScreen('user')}
      />
      {(path === '/' || id) && phase === 'offline' && (
        <div className="wrap listHint" role="status">
          <ListStatus list={account.list} />
          <Button size="sm" onClick={account.list.retry}>
            <RefreshCw />
            {tr('Réessayer')}
          </Button>
        </div>
      )}
      {path === '/' ? (
        <Home
          items={selection}
          trending={page.trending}
          editorial={page.editorial!}
          saved={saved}
          save={bookmark}
          search={search}
          saveFailed={saveFailed}
        />
      ) : path === '/install' ? (
        <Install />
      ) : isSocialPath(path) ? (
        <Community account={account} signIn={signIn} path={path} />
      ) : path === '/watchlist' ? (
        <WatchlistPage
          key={account.user?.id}
          list={account.list}
          search={() => setScreen('add')}
          signIn={account.config ? () => setScreen('user') : undefined}
        />
      ) : path === '/studio' ? (
        <Suspense
          fallback={
            <main className="wrap page">
              <PanelLoading label={tr('Studio de partage')} />
            </main>
          }
        >
          <ReelStudio key={account.user?.id || 'guest'} account={account} signIn={signIn} />
        </Suspense>
      ) : ['/pricing', '/workspace', '/poll'].includes(path) ? (
        <Commerce
          key={path + (account.user?.id ?? '')}
          path={path}
          account={account}
          signIn={() => setScreen('user')}
        />
      ) : page.reference ? (
        <ReferenceTitle item={page.reference} />
      ) : page.person ? (
        <Filmography person={page.person} />
      ) : path === '/compare' ? (
        <Compare selection={selection} query={page.query} />
      ) : path === '/methodology' ? (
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
            discuss={!!account.config}
            title={title}
            selection={selection}
            pending={detail.refreshing && detail.manual && !fallback}
            refresh={detail.refreshing && (resolving || fallback) ? undefined : detail.retry}
            vote={vote}
            saved={isSaved}
            bookmark={() => bookmark(title)}
            rate={() => rate(null)}
            method={() => setScreen('method')}
            share={() => setScreen('share')}
          />
          <div className="details">
            {page.watchEnabled && <WhereToWatch key={id} title={title} />}
            {daily?.personal && (
              <div className="dailyFile">
                <Source name="IMDb" />
                <div>
                  <strong>{tr('Fichier quotidien')}</strong>
                  <small>{tr('Usage personnel')}</small>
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
                <span>{tr('Actualisation impossible.')}</span>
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
              <p role="alert">{tr('Les notes de la communauté sont temporairement indisponibles.')}</p>
            )}
            {resolving ? (
              <div className="panel">
                <PanelLoading label={tr('Chargement des notes…')} />
              </div>
            ) : title.episodes.length > 0 ? (
              <Charts key={title.id} title={title} open={rate} queryString={page.query} />
            ) : (
              ['anime', 'series'].includes(title.kind) && (
                <div className="panel">
                  <EmptyState
                    compact
                    kind="film"
                    title={tr('Épisodes indisponibles')}
                    actions={
                      <Button
                        onClick={detail.retry}
                        disabled={detail.refreshing && detail.manual}
                        size="sm"
                      >
                        <RefreshCw />
                        {tr('Actualiser')}
                      </Button>
                    }
                  >
                    {tr('Seules les notes du titre sont disponibles pour le moment.')}
                  </EmptyState>
                </div>
              )
            )}
            {!resolving && <Comparisons title={title} vote={vote} rate={() => rate(null)} />}
            {account.config && !resolving && (
              <Discussion key={'discussion-' + id} title={title} account={account} signIn={signIn} />
            )}
            <Cast title={title} />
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
          <Suspense fallback={<PanelLoading label={tr('Ouverture de la bibliothèque…')} />}>
            <DesignSystem />
          </Suspense>
        </main>
      ) : path === '/api' ? (
        <Developers origin={page.origin} />
      ) : id || page.status === 503 ? (
        id && detail.loading ? (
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
                    {!!id && (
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
                {!!id
                  ? tr('La source ne répond pas ou le titre a été retiré du catalogue.')
                  : tr('Vérifie le lien ou retrouve le titre avec la recherche.')}
              </EmptyState>
            </div>
          </main>
        )
      ) : (
        <Catalog key={path} selection={selection} route={path} />
      )}
      <Footer />
      <NavigationStatus />
      {screen && (
        <Modal
          close={close}
          label={tr(screens[screen])}
          focusInput={screen !== 'share' && (screen !== 'rate' || !episodeKey)}
        >
          {screen === 'add' && (
            <>
              <Finder selection={selection} pending={false} onPick={bookmark} bookmarks={saved} />
              <ListStatus list={account.list} />
            </>
          )}
          {screen === 'search' && (
            <>
              {account.config && (
                <div className="searchTabs">
                  <Segmented
                    label={tr('Recherche')}
                    options={[
                      ['titles', 'Titres'],
                      ['people', 'Membres'],
                    ]}
                    value={lookup}
                    onChange={setLookup}
                  />
                </div>
              )}
              {lookup === 'people' ? (
                <MemberSearch account={account} compact />
              ) : (
                <Finder selection={selection} pending={false} />
              )}
            </>
          )}
          {screen === 'user' && (
            <>
              {account.authIssue && !account.user && (
                <p role="alert">
                  {tr('Ce lien est invalide ou a expiré. Demande un nouveau lien de connexion.')}
                </p>
              )}
              <Account key={account.user?.id} account={account} close={close} />
            </>
          )}
          {screen === 'rate' &&
            title &&
            (episode === undefined ? (
              <p role="status">{tr('Sélection indisponible')}</p>
            ) : (
              <Rate title={title} episode={episode} account={account} close={close} />
            ))}
          {screen === 'share' && title && !daily?.personal && (
            <Suspense
              fallback={
                <div className="shareOpening">
                  <Loader label={tr('Chargement…')} />
                </div>
              }
            >
              <Share title={title} />
            </Suspense>
          )}
          {screen === 'method' && (
            <>
              <h2>{tr('Comment lire les notes ?')}</h2>
              <a href={local('/methodology')}>{tr('Consulter la méthode complète')}</a>
              <p>
                {tr(
                  'La moyenne sur 10 donne le même poids à chaque source, y compris à la communauté dès sa première note. Les pourcentages d’avis positifs restent séparés.',
                )}
              </p>
              <div className="sourceList">
                {title && !title.ratings.some((r) => r.source === 'Watch Peak') && (
                  <p className="sourceInfo">
                    <b>
                      <Source name="Watch Peak" /> · —
                    </b>
                    <span>{tr('Sans note')}</span>
                  </p>
                )}
                {title?.ratings.map((r) => (
                  <p className="sourceInfo" key={r.source}>
                    <b>
                      <Source name={r.source} /> · {r.raw}
                    </b>
                    <span>
                      {[r.via === r.source ? '' : r.via, voteText(r.count, locale, false, r)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </p>
                ))}
              </div>
              {daily && (
                <p>
                  {tr(
                    'Les notes IMDb proviennent du fichier quotidien. Les autres sources conservent leurs propres délais de mise à jour.',
                  )}
                </p>
              )}
              <p>
                {tr(
                  'Pour les épisodes, la grille utilise les notes disponibles de chaque épisode. « Moy. » donne la moyenne de la saison. Les statistiques suivent tes filtres et ignorent les épisodes sans note. L’écart-type mesure la dispersion des notes autour de leur moyenne. Plus il est petit, plus les notes sont régulières. Un tiret indique une note manquante. Les cases vides ne correspondent à aucun épisode.',
                )}
              </p>
              {daily && (
                <p lang="en">
                  Information courtesy of <a href="https://www.imdb.com/">IMDb</a>{' '}
                  (https://www.imdb.com). Used with permission.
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
