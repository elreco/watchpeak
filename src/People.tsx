import { ChevronRight, Film, UserRound } from 'lucide-react'
import type { CastMember, FilmographyData, Title } from '../shared/model.ts'
import { singular } from '../shared/model.ts'
import { categoryPath, personPath, type CatalogueReference } from '../shared/pages.ts'
import { Source } from './ui/Source.tsx'
import { useLocale } from './Locale.tsx'
import './people.css'

function Portrait({ person }: { person: CastMember }) {
  return (
    <span className="personPhoto">
      {person.photo ? (
        <img width={128} height={128} src={person.photo} loading="lazy" alt="" />
      ) : (
        <UserRound aria-hidden />
      )}
    </span>
  )
}
export function Cast({ title }: { title: Pick<Title, 'cast'> }) {
  const { tr, local } = useLocale()
  if (!title.cast?.length) return null
  return (
    <section className="cast">
      <h2>{tr('Distribution principale')}</h2>
      <div className="castGrid">
        {title.cast.map((p) => (
          <a href={local(personPath(p.id))} key={p.id}>
            <Portrait person={p} />
            <span>
              <strong>{p.name}</strong>
              {p.role && <small>{p.role}</small>}
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

export function Filmography({ person }: { person: FilmographyData }) {
  const { tr, local } = useLocale()
  return (
    <main className="wrap page filmography">
      <nav className="crumbs">
        <a href={local('/')}>{tr('Accueil')}</a>
        <ChevronRight aria-hidden />
        {person.name}
      </nav>
      <header>
        <Portrait person={person} />
        <div>
          <h1>{person.name}</h1>
          <a href={'https://www.themoviedb.org/person/' + person.id} rel="noreferrer" target="_blank">
            <Source name="TMDB" /> <span aria-hidden>↗</span>
          </a>
        </div>
      </header>
      <h2>{tr('Filmographie sélective')}</h2>
      {person.credits.length ? (
        <div className="creditGrid">
          {person.credits.map((c) => (
            <a key={c.path} href={local(c.path)}>
              <span className="creditPoster">
                {c.poster ? (
                  <img src={c.poster} alt="" width={342} height={513} loading="lazy" />
                ) : (
                  <Film aria-hidden />
                )}
              </span>
              <div>
                <small>
                  {tr(singular[c.kind])} · {c.year}
                </small>
                <strong>{c.name}</strong>
                {c.role && <small>{tr(c.role)}</small>}
              </div>
            </a>
          ))}
        </div>
      ) : (
        <p>{tr('Aucun titre disponible.')}</p>
      )}
    </main>
  )
}

// Preserve old audience links even before this title has a catalogue match.
export function ReferenceTitle({ item }: { item: CatalogueReference }) {
  const { tr, local, tag } = useLocale()
  const kind = tr(singular[item.kind])
  return (
    <main className="wrap page filmography">
      <nav className="crumbs">
        <a href={local('/')}>{tr('Accueil')}</a>
        <ChevronRight aria-hidden />
        <a href={local(categoryPath(item.kind))}>{tr(item.kind === 'series' ? 'Séries' : 'Films')}</a>
      </nav>
      <header className="referenceTitle">
        {item.poster && <img width={164} height={246} src={item.poster} alt="" />}
        <div>
          <small>{[kind, item.year].filter(Boolean).join(' · ')}</small>
          <h1>{item.name}</h1>
          {item.synopsis && <p>{item.synopsis}</p>}
          <p>{tr('Ce titre ne figure pas encore dans le comparateur.')}</p>
          <a href={item.sourceURL} rel="noreferrer" target="_blank">
            <Source name="TMDB" />
            {item.rating ? (
              <span>
                {item.rating.raw} · {item.rating.count?.toLocaleString(tag)}{' '}
                {tr(item.rating.count === 1 ? 'note' : 'notes')}
              </span>
            ) : (
              tr('Voir la fiche')
            )}
            <span aria-hidden>↗</span>
          </a>
        </div>
      </header>
      <Cast title={item} />
    </main>
  )
}
