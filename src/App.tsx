import { localTitle } from '../shared/locale.ts'
import { returnPathAfterLogin } from '../shared/auth.ts'
import { LocaleContext, useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import {
  currentTitle,
  maxAgeMs,
  cacheAge,
  needsObservation,
  episodeCacheTimes,
} from '../shared/freshness.ts'
import { useClock } from './useClock.ts'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Home } from './Home.tsx'
import { Compare } from './Compare.tsx'
import { Developers } from './Developers.tsx'
import { Commerce } from './Commerce.tsx'
import { Method, Footer, TitleOverview } from './Reference.tsx'
import type { PageData } from '../shared/pages.ts'
import { ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import { SiteHeader } from './SiteHeader.tsx'
import { type Episode, keyOf, mergeCommunity, validId, isPress } from '../shared/model.ts'
import { ListStatus, WatchlistPage } from './WatchlistPage.tsx'
import { Account, Rate, useAccount, profileInitial } from './account.tsx'
import { Charts, Comparisons } from './Charts.tsx'
import { Catalog, Finder, Shelf } from './Catalog.tsx'
import { Button, Loader, Modal } from './ui/components.tsx'
import { EmptyState, PanelLoading, TitleLoading } from './ui/feedback.tsx'
import { Hero } from './Hero.tsx'
import { useTitle } from './useResource.ts'

const Share = lazy(() => import('./Share.tsx').then((m) => ({ default: m.Share })))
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
    <LocaleContext.Provider value={page.locale ?? 'fr'}>
      <Page page={page} />
    </LocaleContext.Provider>
  )
}
function Page({ page }: { page: PageData }) {
  const { tr, local, locale, tag } = useLocale()

  const { path, selection } = page
  const [returnPath, setReturnPath] = useState('/')
  const [screen, setScreen] = useState<keyof typeof screens | null>(null)
  const [episodeKey, setEpisodeKey] = useState<string | null>(null)
  const close = () => {
    setScreen(null)
    if (path === '/auth/callback') location.replace(returnPath)
  }
  const id = path.startsWith('/titre/') ? path.slice(7) : ''
  const detail = useTitle(validId.test(id) ? id : '', page.title)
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
  const communityAge = now - (account.updatedAt || Date.parse(detail.data?.fetchedAt ?? ''))
  const title = detail.data
    ? mergeCommunity(
        localTitle(currentTitle(detail.data, now), locale),
        communityAge >= maxAgeMs ? [] : account.community,
      )
    : undefined
  const isSaved = saved.some((t) => t.id === id)
  // Keep the open dialog in sync with the same fresh scores as the chart.
  const episode =
    screen === 'rate' && episodeKey ? title?.episodes.find((e) => keyOf(e) === episodeKey) : null
  function rate(ep: Episode | null) {
    setEpisodeKey(ep ? keyOf(ep) : null)
    setScreen('rate')
  }
  const search = () => setScreen('search')
  const resolving = title?.cached && detail.refreshing && !detail.revision
  const fallback = detail.error || (title?.cached && !resolving)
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
      <SiteHeader
        path={path}
        kind={title?.kind}
        resolving={account.authPending}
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
      ) : path === '/liste' ? (
        <WatchlistPage
          key={account.user?.id}
          list={account.list}
          search={() => setScreen('add')}
          signIn={account.config ? () => setScreen('user') : undefined}
        />
      ) : ['/offres', '/espace', '/vote'].includes(path) ? (
        <Commerce
          key={path + (account.user?.id ?? '')}
          path={path}
          account={account}
          signIn={() => setScreen('user')}
        />
      ) : path === '/comparer' ? (
        <Compare selection={selection} query={page.query} />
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
                {title.cached ? (
                  <span>
                    {tr('Notes récentes indisponibles. Métadonnées du')}{' '}
                    {new Date(title.fetchedAt).toLocaleDateString(tag, { timeZone: 'UTC' })}.
                  </span>
                ) : (
                  <span>
                    {tr('Actualisation impossible.')} {tr('Consulté à')}{' '}
                    {new Date(title.fetchedAt).toISOString().slice(11, 16)} UTC
                  </span>
                )}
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
            {!resolving && <Comparisons title={title} rate={() => rate(null)} />}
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
      ) : id ? (
        detail.loading ? (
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
          {screen === 'search' && <Finder selection={selection} pending={false} />}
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
                {title && !title.ratings.some((r) => r.source === 'Watch Peak') && (
                  <p className="sourceInfo">
                    <b>
                      <Source name="Watch Peak" /> · —
                    </b>
                    <span>{tr('Sans note')}</span>
                  </p>
                )}
              </div>
              {title?.ratings.some(isPress) && (
                <p>
                  {tr(
                    'Les notes de la presse sont affichées séparément et restent hors du score global.',
                  )}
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
                    'Une fiche visible vérifie les notes externes chaque minute. Les fournisseurs ont leur propre délai de mise à jour. Les relevés historiques sont exclus.',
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
