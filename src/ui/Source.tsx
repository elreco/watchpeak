import { useLocale } from '../Locale.tsx'
import { ArrowUpRight, Ticket } from 'lucide-react'
import { imdbEpisodeLink } from '../../shared/providerLinks.ts'
import type { Episode } from '../../shared/model.ts'
import { code } from '../../shared/analytics.ts'
import logos from '../../shared/logos.json'
const marks: Record<string, { path: string; fill: string }> = logos
const ink: Record<string, string> = {
  Steam: '#e2efff',
  TMDB: '#66dbea',
  Trakt: '#ff5059',
  IGDB: '#ba9bf4',
  IMDb: '#111217',
}
export function Source({ name }: { name: string }) {
  const { tr } = useLocale()
  const key = name.split(' ')[0] === 'IGDB' ? 'IGDB' : name
  const icon = marks[key]
  if (name === 'AlloCiné' || name === 'AlloCiné presse')
    return (
      <span className="source" data-source="AlloCiné">
        {import.meta.env.HAS_ALLOCINE_LOGO ? (
          <img width="17" height="17" src="/sources/allocine.png" alt="" />
        ) : (
          <Ticket aria-hidden="true" size={17} />
        )}
        {tr(name)}
      </span>
    )
  if (name === 'TVmaze' || name === 'RAWG')
    return (
      <span className="source" data-source={name}>
        {name === 'RAWG' && import.meta.env.HAS_RAWG_LOGO && (
          <img width="17" height="17" src="/sources/rawg.png" alt="" />
        )}
        {name === 'TVmaze' && import.meta.env.HAS_TVMAZE_LOGO ? (
          <img src="/sources/tvmaze.png" width="60" height="19" alt="TVmaze" />
        ) : (
          name
        )}
      </span>
    )
  if (!Object.hasOwn(marks, key) && name !== 'Watch Peak') return <>{tr(name)}</>
  return (
    <span data-source={name} className="source">
      {name === 'Watch Peak' ? (
        <img width="20" height="17" src="/brand/mark.svg" alt="" />
      ) : (
        icon && (
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox={name === 'IMDb' ? '1 6.5 22 11' : '0 0 24 24'}
            fill={ink[key] ?? icon.fill}
          >
            <path d={icon.path} />
          </svg>
        )
      )}
      {name === 'IMDb' ? <span className="sr-only">IMDb</span> : tr(name)}
    </span>
  )
}

export function EpisodeIMDb({
  titleId,
  episode,
  compact = false,
}: {
  titleId: string
  episode: Episode
  compact?: boolean
}) {
  const { tr } = useLocale()
  const link = imdbEpisodeLink(titleId, episode)
  if (!link || (compact && !link.exact)) return null
  const season = tr('Saison') + ' ' + episode.s
  const label = link.exact
    ? tr('Voir les notes sur') + ' IMDb · ' + code(episode) + ' · ' + episode.name
    : tr('Voir les épisodes') + ' · ' + season + ' · IMDb'
  return (
    <a
      className="episodeIMDb"
      href={link.href}
      aria-label={label}
      title={label}
      target="_blank"
      rel="noreferrer"
    >
      {!compact && (link.exact ? tr('Voir les notes') : season)}
      <Source name="IMDb" />
      <ArrowUpRight aria-hidden="true" />
    </a>
  )
}
