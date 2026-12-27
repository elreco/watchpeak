import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  FolderDown,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { preferredLocale, supportedLocale, languages } from '../shared/locale.ts'
import { devicePreference } from './languagePreference.ts'
import { communityName, singular } from '../shared/model.ts'
import { titleIdFromPath, titlePath } from '../shared/pages.ts'
import { LocaleContext, useLocale } from './Locale.tsx'
import { copies, type Download, removeCopy } from './device.ts'
import { Brand, Button } from './ui/components.tsx'
import { Source } from './ui/Source.tsx'
import { RatingTile } from './ui/RatingTile.tsx'
import './style.css'
import './offline.css'

// The same static entry handles /offline and a failed page navigation. It doesn't
// bootstrap the account, contact providers or need any server-rendered page data.
function deviceLocale() {
  const params = new URLSearchParams(location.search)
  return (
    supportedLocale(params.get('lang')) ??
    devicePreference() ??
    preferredLocale(navigator.languages?.join(',') || navigator.language)
  )
}
function selected() {
  return location.hash.startsWith('#copy-') ? location.hash.slice(6) : titleIdFromPath(location.pathname)
}
function Reader({ item, online, remove }: { item: Download; online: boolean; remove: () => void }) {
  const { local, tr } = useLocale()
  const ratings = item.ratings.some((r) => r.source === communityName)
    ? item.ratings
    : [{ source: communityName, value: null, percentage: undefined }, ...item.ratings]
  return (
    <>
      <a className="deviceLink" href={local('/offline')}>
        <ArrowLeft />
        {tr('Mes fiches hors ligne')}
      </a>
      <section className="copyHeading">
        <RatingTile value={item.score} title={tr('Score global')} />
        <div>
          <small>
            {tr(singular[item.kind])} · {item.year}
          </small>
          <h1>{item.name}</h1>
        </div>
      </section>
      <p>{tr('Copie enregistrée sur cet appareil. Les notes peuvent avoir changé.')}</p>
      <div className="copyRatings">
        {ratings.map((r) => (
          <div key={r.source}>
            <Source name={r.source} />
            {r.percentage ? <b>{r.percentage}</b> : <RatingTile value={r.value} />}
          </div>
        ))}
      </div>
      {item.episodes.length > 0 && (
        <section className="copySeasons">
          <h2>{tr('Notes par épisode')}</h2>
          {Object.entries(Object.groupBy(item.episodes, (ep) => ep.s)).map(([season, episodes]) => (
            <div key={season}>
              <h3>
                {tr('Saison')} {season}
              </h3>
              <div className="copyGrid">
                {episodes?.map((ep) => (
                  <span key={ep.e}>
                    <small>E{ep.e}</small>
                    <RatingTile value={ep.v} title={ep.name} />
                  </span>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
      <div className="actions">
        {online && (
          <a className="button" data-variant="primary" href={local(titlePath(item))}>
            {tr('Voir la fiche')} <ArrowUpRight />
          </a>
        )}
        <Button variant="ghost" onClick={remove}>
          <Trash2 />
          {tr('Supprimer la copie')}
        </Button>
      </div>
    </>
  )
}
function Library() {
  const { local, tr, locale } = useLocale()
  const [id, setId] = useState(selected)
  const [online, setOnline] = useState(navigator.onLine)
  const [items, setItems] = useState<Download[]>([])
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const item = items.find((entry) => entry.id === id)
  const fallback = !['/offline', '/offline.html'].includes(location.pathname)
  useEffect(() => {
    function refresh() {
      try {
        setItems(copies(localStorage))
      } catch {
        setError('Le stockage de cet appareil est indisponible.')
      }
      setOnline(navigator.onLine)
      setId(selected())
      setReady(true)
    }
    const events = ['storage', 'pageshow', 'hashchange', 'online', 'offline']
    refresh()
    for (const event of events) window.addEventListener(event, refresh)
    return () => {
      for (const event of events) window.removeEventListener(event, refresh)
    }
  }, [])
  useEffect(() => {
    document.title = (item?.name ?? tr('Mes fiches hors ligne')) + ' · Watch Peak'
  }, [item, locale])
  function remove() {
    try {
      removeCopy(localStorage, id)
      location.replace(local('/offline'))
    } catch {
      setError('Impossible de supprimer la copie.')
    }
  }
  return (
    <main className="wrap library">
      <header>
        <Brand />
        {!online && (
          <span role="status">
            <WifiOff />
            {tr('Hors ligne')}
          </span>
        )}
      </header>
      {error && <p role="alert">{tr(error)}</p>}
      {ready &&
        (item ? (
          <Reader item={item} online={online} remove={remove} />
        ) : (
          <>
            <h1>{tr('Mes fiches hors ligne')}</h1>
            {fallback && (
              <p>
                {tr(
                  online
                    ? 'La page n’a pas pu être chargée.'
                    : 'Pas de connexion. Tu peux consulter les fiches enregistrées ici.',
                )}
              </p>
            )}
            {items.length > 0 ? (
              <div className="copyList">
                {items.map((entry) => (
                  <a key={entry.id} href={local('/offline#copy-' + entry.id)}>
                    <RatingTile value={entry.score} />
                    <span>
                      <b>{entry.name}</b>
                      <small>
                        {tr(singular[entry.kind])} · {entry.year}
                      </small>
                    </span>
                    <ChevronRight />
                  </a>
                ))}
              </div>
            ) : (
              !error && (
                <div className="copyEmpty panel">
                  <FolderDown />
                  <b>{tr('Aucune fiche enregistrée sur cet appareil.')}</b>
                  <p>
                    {tr(
                      'Sur une fiche, touche le bouton de téléchargement près des sources pour garder les notes sur cet appareil.',
                    )}
                  </p>
                </div>
              )
            )}
            <div className="actions">
              {fallback && (
                <Button variant="primary" onClick={() => location.reload()}>
                  <RefreshCw />
                  {tr('Réessayer')}
                </Button>
              )}
              <a className="button" href={local('/')}>
                {tr('Accueil')} <ArrowUpRight />
              </a>
            </div>
          </>
        ))}
    </main>
  )
}
const locale = deviceLocale()
document.documentElement.lang = languages[locale].tag
createRoot(document.getElementById('root')!).render(
  <LocaleContext.Provider value={locale}>
    <Library />
  </LocaleContext.Provider>,
)
