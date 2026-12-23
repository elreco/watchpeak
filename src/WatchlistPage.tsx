import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CloudCheck,
  CloudOff,
  Compass,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  X,
} from 'lucide-react'
import { type Card, labels, singular } from '../shared/model.ts'
import { picks } from '../shared/picks.ts'
import { titlePath } from '../shared/pages.ts'
import { useLocale } from './Locale.tsx'
import type { Watchlist } from './useWatchlist.ts'
import { Artwork, CollectionLoading, EmptyState } from './ui/feedback.tsx'
import { Button, Choice, Field, IconButton, Loader } from './ui/components.tsx'
import './watchlist.css'

export function ListStatus({ list }: { list: Watchlist }) {
  const { tr } = useLocale()
  const { phase } = list
  if (phase === 'loading' || phase === 'syncing')
    return <Loader compact label={tr('Synchronisation…')} />
  return (
    <span className="listStatus" data-state={phase} role="status">
      {phase === 'guest' ? (
        <>
          <Smartphone />
          {tr('Sur cet appareil')}
        </>
      ) : phase === 'synced' ? (
        <>
          <CloudCheck />
          {tr('Liste synchronisée')}
        </>
      ) : (
        <>
          <CloudOff />
          {tr(phase === 'failed' ? 'Enregistrement impossible' : 'Synchronisation en attente')}
        </>
      )}
    </span>
  )
}
export function ListShortcut({ list }: { list: Watchlist }) {
  const { tr, local } = useLocale()
  return (
    <a className="listShortcut" href={local('/liste')}>
      <span className="listGlyph">
        <Bookmark />
      </span>
      <span>
        <b>
          {tr('Ma liste')} {list.phase !== 'loading' && <small>· {list.items.length}</small>}
        </b>
        <ListStatus list={list} />
      </span>
      <ArrowRight />
    </a>
  )
}
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
export function WatchlistPage({
  list,
  signIn,
  search,
}: {
  list: Watchlist
  signIn?: () => void
  search: () => void
}) {
  const { tr, local, tag } = useLocale()
  const [query, setQuery] = useState('')
  const [type, setType] = useState('Tout')
  const [sort, setSort] = useState('Ajouts récents')
  const [last, setLast] = useState<Card>()
  useEffect(() => {
    if (!last) return
    const timer = setTimeout(() => setLast(undefined), 6000)
    return () => clearTimeout(timer)
  }, [last])
  const { items, phase } = list
  const term = fold(query.trim())
  const visible = items.filter(
    (c) => (type === 'Tout' || type === labels[c.kind]) && fold(c.name + ' ' + c.year).includes(term),
  )
  if (sort === 'A → Z') visible.sort((a, b) => a.name.localeCompare(b.name, tag, { numeric: true }))
  if (sort === 'Année de sortie') visible.sort((a, b) => b.year.localeCompare(a.year))
  const issue = phase === 'offline' || phase === 'failed'
  const guest = phase === 'guest' || (!signIn && phase === 'failed')
  const waiting = phase === 'loading' || (phase === 'syncing' && !items.length)
  return (
    <main className="wrap page listPage">
      <div className="listHeading">
        <div>
          <h1>{tr('Ma liste')}</h1>
          <div className="listSummary">
            {!waiting && (
              <span>
                {items.length} {tr(items.length === 1 ? 'titre enregistré' : 'titres enregistrés')}
              </span>
            )}
            <ListStatus list={list} />
          </div>
        </div>
        <Button onClick={search} variant="primary">
          <Plus />
          {tr('Ajouter un titre')}
        </Button>
      </div>
      {guest && signIn && (
        <div className="listHint">
          <CloudCheck />
          <span>{tr('Connecte-toi pour retrouver ta liste sur tous tes appareils.')}</span>
          <Button onClick={signIn} size="sm">
            {tr('Connexion')}
            <ArrowRight />
          </Button>
        </div>
      )}
      {issue && (
        <div className="listHint" role="alert">
          <CloudOff />
          <span>
            {tr(
              phase === 'offline'
                ? 'Impossible de joindre ton compte. Les changements en attente seront envoyés au retour du réseau.'
                : 'Impossible de modifier ta liste. Vérifie que le stockage est autorisé sur ton appareil.',
            )}
          </span>
          <Button onClick={list.retry} size="sm">
            <RefreshCw />
            {tr('Réessayer')}
          </Button>
        </div>
      )}
      {waiting ? (
        <CollectionLoading />
      ) : items.length ? (
        <>
          <div className="listTools">
            <Field
              label={tr('Rechercher dans ma liste')}
              hideLabel
              icon={Search}
              placeholder={tr('Rechercher dans ma liste')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              action={
                query ? (
                  <IconButton
                    size="sm"
                    label={tr('Effacer la recherche')}
                    variant="ghost"
                    onClick={() => setQuery('')}
                  >
                    <X />
                  </IconButton>
                ) : undefined
              }
            />
            <Choice
              label={tr('Type de média')}
              value={type}
              onChange={setType}
              options={['Tout', ...Object.values(labels)]}
            />
            <Choice
              label={tr('Trier par')}
              value={sort}
              onChange={setSort}
              options={['Ajouts récents', 'A → Z', 'Année de sortie']}
            />
          </div>
          {visible.length ? (
            <div
              className={'shelf savedShelf' + (visible.every((x) => x.kind === 'game') ? ' games' : '')}
            >
              {visible.map((item) => (
                <article key={item.id}>
                  <a href={local(titlePath(item))}>
                    <Artwork src={item.poster ?? picks.find((p) => p.id === item.id)?.poster} />
                    <b>{item.name}</b>
                    <small>{[tr(singular[item.kind]), item.year].filter(Boolean).join(' · ')}</small>
                  </a>
                  <IconButton
                    size="sm"
                    label={tr('Retirer de ma liste ·') + ' ' + item.name}
                    onClick={() => {
                      list.toggle(item)
                      setLast(item)
                    }}
                  >
                    <BookmarkCheck />
                  </IconButton>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              kind="search"
              title={tr('Aucun résultat')}
              actions={
                <Button
                  onClick={() => {
                    setType('Tout')
                    setQuery('')
                  }}
                >
                  {tr('Effacer la recherche')}
                </Button>
              }
            >
              {tr('Essaie un autre titre ou une autre catégorie.')}
            </EmptyState>
          )}
        </>
      ) : (
        !issue && (
          <div className="panel">
            <EmptyState
              kind="saved"
              title={tr('Ta liste est vide')}
              actions={
                <a className="button" href={local('/explorer/series')}>
                  <Compass />
                  {tr('Explorer les titres')}
                </a>
              }
            >
              {tr('Sur une fiche, appuie sur « Ma liste » pour retrouver le titre ici.')}
            </EmptyState>
          </div>
        )
      )}
      {last && !items.some((x) => x.id === last.id) && (
        <div className="listUndo" role="status">
          <span>
            {tr('Titre retiré')} · {last.name}
          </span>
          <Button
            size="sm"
            onClick={() => {
              list.toggle(last)
              setLast(undefined)
            }}
          >
            {tr('Annuler le retrait')}
          </Button>
        </div>
      )}
    </main>
  )
}
