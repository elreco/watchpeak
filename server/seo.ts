import { isSocialPath } from '../shared/social.ts'
import { translator, localURL, locales, languages } from '../shared/locale.ts'
import { overview } from '../shared/pages.ts'
import { labels, mergeCommunity, singular, scoreText, type Title } from '../shared/model.ts'
import {
  pageKind,
  categoryTitle,
  categoryPath,
  ordered,
  topics,
  snippet,
  otherPaths,
  indexPaths,
  featuredPicks,
  kinds,
  titlePath,
  type PageData,
} from '../shared/pages.ts'
import { picks } from '../shared/picks.ts'
import { cardPath, scope } from '../shared/share.ts'

const xml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export const serialized = (data: unknown) =>
  JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029')
const copy: Record<string, [string, string]> = {
  '/': [
    'Watch Peak — Notes de séries, films, jeux vidéo et animés',
    'Comparez les notes du public. Visualisez les épisodes par saison, trouvez les meilleurs titres et partagez vos graphiques avec Watch Peak.',
  ],
  '/compare': [
    'Comparer des titres | Watch Peak',
    'Compare jusqu’à cinq titres par plateforme et par saison. Explore les notes du public pour les films, séries, jeux et animés.',
  ],
  '/methodology': [
    'Comment Watch Peak calcule les notes et les classements',
    'Sources, moyenne sur 10, pourcentages, notes de la communauté et lecture des heatmaps. Comprenez les calculs de Watch Peak avec des exemples.',
  ],
  '/api': [
    'API et MCP des notes du public | Watch Peak',
    'Utilisez les notes agrégées de Watch Peak depuis votre application ou votre assistant IA. Découvrez les outils MCP et les routes de l’API REST.',
  ],
  '/pricing': [
    'Offres et tarifs | Watch Peak',
    'Comparez les offres Plus, Creator et Studio. Les notes et une première campagne de vote sont gratuites.',
  ],
  '/workspace': ['Mon espace | Watch Peak', 'Mon espace'],
  '/poll': ['Vote de la communauté | Watch Peak', 'Vote de la communauté'],
  '/watchlist': ['Ma liste | Watch Peak', 'Vos titres enregistrés sur Watch Peak.'],
  '/auth/callback': ['Connexion | Watch Peak', 'Retour de connexion à Watch Peak.'],
  '/design-system': ['Design system | Watch Peak', 'Composants de Watch Peak.'],
}
export const isPublic = ({ path, status }: PageData) =>
  status === 200 && !otherPaths.includes(path) && !isSocialPath(path)
function metadata(page: PageData) {
  const { path, status } = page
  if (isSocialPath(path)) {
    const tr = translator(page.locale)
    return [
      tr(path === '/community' ? 'Communauté' : path === '/profile' ? 'Mon profil' : 'Profil') +
        ' | Watch Peak',
      tr('Découvre les notes et les discussions de la communauté.'),
    ]
  }
  const kind = pageKind(path)
  const rank = path.startsWith('/rankings/')
  if (page.locale && page.locale !== 'fr') {
    const tr = translator(page.locale)
    const branded = (label: string) => label + ' | Watch Peak'
    if (status !== 200)
      return [
        branded(tr(status === 404 ? 'Page introuvable' : 'Fiche indisponible')),
        tr(copy['/404']?.[1] ?? 'Retrouvez les fiches de Watch Peak depuis le catalogue.'),
      ]
    if (page.title) {
      const t = mergeCommunity(page.title, page.community ?? [])
      const headline = t.name + (t.year ? ' (' + t.year.slice(0, 4) + ')' : '')
      const label = tr(
        t.episodes.length
          ? 'notes par épisode et par saison'
          : t.kind === 'game'
            ? 'notes des joueurs'
            : 'notes du public',
      )
      return [
        branded(headline + ' — ' + label),
        headline + ' · ' + tr(singular[t.kind]) + ' · ' + overview(t, page.locale).slice(0, 170),
      ]
    }
    if (kind)
      return [
        branded(tr(categoryTitle(kind, rank))),
        tr(categoryTitle(kind, rank)) +
          ' · ' +
          tr(
            rank
              ? 'Le classement évolue avec les notes des plateformes et les notes Watch Peak. Choisis une source pour comparer ses résultats.'
              : topics[kind],
          ),
      ]
    if (path === '/')
      return [
        tr('Watch Peak — Notes et classements de séries, films, jeux vidéo et animés'),
        tr(copy[path][1]),
      ]
    const text =
      path === '/compare'
        ? 'Comparer des titres'
        : path === '/pricing'
          ? 'Offres et tarifs'
          : path === '/poll'
            ? 'Vote de la communauté'
            : path === '/workspace'
              ? 'Mon espace'
              : path === '/api'
                ? 'API et MCP'
                : path === '/methodology'
                  ? 'Sources et méthode'
                  : path === '/watchlist'
                    ? 'Ma liste'
                    : 'Connexion'
    return [branded(tr(text)), tr(copy[path]?.[1] ?? text)]
  }
  if (status !== 200)
    return [
      status === 404 ? 'Page introuvable | Watch Peak' : 'Fiche indisponible | Watch Peak',
      'Retrouvez les fiches de Watch Peak depuis le catalogue.',
    ]
  if (page.title) {
    const t = mergeCommunity(page.title, page.community ?? [])
    const label = t.episodes.length
      ? 'notes par épisode et par saison'
      : t.kind === 'game'
        ? 'notes des joueurs'
        : 'notes du public'
    return [
      t.name + (t.year ? ' (' + t.year.slice(0, 4) + ')' : '') + ' — ' + label + ' | Watch Peak',
      snippet(t),
    ]
  }
  if (kind)
    return [
      categoryTitle(kind, rank) +
        ' — ' +
        (rank ? 'Top et notes par source' : 'Notes et avis') +
        ' | Watch Peak',
      rank
        ? 'Les ' +
          {
            series: 'séries les mieux notées',
            anime: 'animés les mieux notés',
            movie: 'films les mieux notés',
            game: 'jeux vidéo les mieux notés',
          }[kind] +
          ' de la sélection Watch Peak. Comparez les moyennes et filtrez le classement par plateforme.'
        : topics[kind],
    ]
  return copy[path] ?? copy['/']
}
function structured(page: PageData, name: string, description: string) {
  const { path, origin, selection } = page
  const kind = pageKind(path)
  const tr = translator(page.locale)
  const url = origin + localURL(path, page.locale)
  const publisher = { '@id': origin + '/#organization' }
  const website = { '@id': origin + '/#website' }
  const crumbs = [{ name: tr('Accueil'), item: origin + localURL('/', page.locale) }]
  const nodes: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      ...publisher,
      name: 'Watch Peak',
      url: origin + '/',
      logo: origin + '/brand/mark.svg',
    },
    {
      '@type': 'WebSite',
      ...website,
      name: 'Watch Peak',
      inLanguage: languages[page.locale ?? 'fr'].tag,
      url: origin + '/',
      publisher,
    },
  ]
  const doc: Record<string, unknown> = {
    '@type': kind || path === '/' ? 'CollectionPage' : 'WebPage',
    '@id': url + '#page',
    url,
    name,
    description,
    inLanguage: languages[page.locale ?? 'fr'].tag,
    isPartOf: website,
    publisher,
  }
  if (page.title) {
    const t = mergeCommunity(page.title, page.community ?? [])
    const entity = origin + titlePath(t) + '#title'
    const own = t.ratings.find((r) => r.source === 'Watch Peak')
    const type = t.kind === 'movie' ? 'Movie' : t.kind === 'game' ? 'VideoGame' : 'TVSeries'
    const external = t.ratings
      .filter(
        (r) => r.source !== 'Watch Peak' && /^https:\/\//.test(r.url) && !r.via.startsWith('Wikidata'),
      )
      .map((r) => r.url)
    const data: Record<string, unknown> = {
      '@type': type,
      '@id': entity,
      name: t.name,
      url,
      description,
      ...(t.poster ? { image: t.poster } : {}),
      ...(t.genres.length ? { genre: t.genres } : {}),
      ...(external.length ? { sameAs: [...new Set(external)] } : {}),
    }
    if (t.episodes.length) {
      // A selected season or a partial grid is not a reliable count of all released episodes.
      const bySeason = Object.groupBy(t.episodes, (e) => e.s)
      data.containsSeason = Object.keys(bySeason)
        .slice(0, 50)
        .map((s) => ({
          '@type': 'TVSeason',
          seasonNumber: Number(s),
          name: t.name + ' — Saison ' + s,
          url: url + '?season=' + s,
        }))
    }
    // AggregateRating describes votes collected here only, never a blend of other sites.
    if (own?.count)
      data.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Number(scoreText(own.value)),
        ratingCount: own.count,
        bestRating: 10,
        worstRating: 1,
      }
    nodes.push(data)
    doc.mainEntity = { '@id': entity }
    crumbs.push(
      { name: tr(labels[t.kind]), item: origin + localURL(categoryPath(t.kind), page.locale) },
      { name: t.name, item: url },
    )
  } else if (kind || path === '/') {
    const items = kind
      ? path.startsWith('/rankings/')
        ? ordered(selection, kind)
        : selection.filter((t) => t.kind === kind)
      : featuredPicks.map((id) => selection.find((t) => t.id === id)!).filter(Boolean)
    const list = {
      '@type': 'ItemList',
      name: kind ? name : tr('La sélection Watch Peak'),
      numberOfItems: items.length,
      itemListElement: items.map((t: Title, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: t.name,
        url: origin + localURL(titlePath(t), page.locale),
      })),
    }
    if (items.length) doc.mainEntity = list
    if (kind) crumbs.push({ name: tr(categoryTitle(kind, path.startsWith('/rankings/'))), item: url })
  } else
    crumbs.push({
      name: tr(
        path === '/compare'
          ? 'Comparer des titres'
          : path === '/pricing'
            ? 'Offres et tarifs'
            : path === '/methodology'
              ? 'Sources et méthode'
              : 'API et MCP',
      ),
      item: url,
    })
  if (crumbs.length > 1)
    doc.breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
    }
  nodes.push(doc)
  return { '@context': 'https://schema.org', '@graph': nodes }
}
export function pageHead(page: PageData) {
  const [name, description] = metadata(page)
  const { path, origin, title } = page
  const tr = translator(page.locale)
  const url = origin + localURL(path, page.locale)
  const publicPage = isPublic(page)
  const tags = [
    '<title>' + xml(name) + '</title>',
    '<meta name="description" content="' + xml(description) + '" />',
    '<meta name="robots" content="' +
      (publicPage
        ? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
        : 'noindex,nofollow') +
      '" />',
  ]
  if (!publicPage) return tags.join('\n')
  if (path === '/')
    tags.push(
      '<link rel="preconnect" href="https://image.tmdb.org" />',
      '<link rel="preconnect" href="https://static.tvmaze.com" />',
    )
  const { season, source, query } = scope(
    new URLSearchParams(page.query),
    title ? mergeCommunity(title, page.community ?? []) : undefined,
  )
  const sharedQuery =
    query + (page.locale && page.locale !== 'fr' ? (query ? '&' : '?') + 'lang=' + page.locale : '')
  const image =
    origin + (title ? cardPath(title.id) + sharedQuery : localURL('/brand/watch-peak.png', page.locale))
  const headline = title
    ? [title.name, season ? tr('Saison') + ' ' + season : null, source, 'Watch Peak']
        .filter(Boolean)
        .join(' · ')
    : name
  tags.push('<link rel="canonical" href="' + xml(url) + '" />')
  for (const locale of locales)
    tags.push(
      '<link rel="alternate" hreflang="' +
        (locale === 'pt' ? 'pt-BR' : locale) +
        '" href="' +
        xml(origin + localURL(path, locale)) +
        '" />',
    )
  tags.push('<link rel="alternate" hreflang="x-default" href="' + xml(origin + path) + '" />')
  const social = {
    'og:type':
      title?.kind === 'series' || title?.kind === 'anime'
        ? 'video.tv_show'
        : title?.kind === 'movie'
          ? 'video.movie'
          : 'website',
    'og:locale': languages[page.locale ?? 'fr'].tag.replace('-', '_'),
    'og:site_name': 'Watch Peak',
    'og:title': headline,
    'og:description': description,
    'og:url':
      path === '/compare' && page.query
        ? origin + localURL(path + '?' + page.query, page.locale)
        : origin + path + sharedQuery,
    'og:image': image,
    'og:image:type': 'image/png',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': headline,
    'twitter:card': 'summary_large_image',
    'twitter:title': headline,
    'twitter:description': description,
    'twitter:image': image,
    'twitter:image:alt': headline,
  }
  for (const [key, value] of Object.entries(social))
    tags.push(
      '<meta ' +
        (key.startsWith('twitter:') ? 'name' : 'property') +
        '="' +
        key +
        '" content="' +
        xml(value) +
        '" />',
    )
  tags.push(
    '<script type="application/ld+json">' +
      serialized(structured(page, name, description)) +
      '</script>',
  )
  return tags.join('\n')
}

export function sitemap(origin: string) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    indexPaths.map((path) => '  <url><loc>' + xml(origin + path) + '</loc></url>').join('\n') +
    '\n</urlset>\n'
  )
}
export function robots(origin: string) {
  return [
    'User-agent: *',
    'User-agent: OAI-SearchBot',
    'User-agent: Bingbot',
    'User-agent: Googlebot',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Allow: /ui/card/',
    'Disallow: /ui/',
    'Disallow: /v1/',
    'Disallow: /mcp',
    'Disallow: /health',
    '',
    'Sitemap: ' + origin + '/sitemap.xml',
    '',
  ].join('\n')
}
export function guide(origin: string) {
  const link = (name: string, path: string) => '- [' + name + '](' + origin + path + ')'
  return [
    '# Watch Peak',
    '',
    '> Comparateur francophone de notes de séries, films, jeux vidéo et animés.',
    '',
    '## Méthode et attribution',
    '',
    link('Sources, calcul des scores et limites', '/methodology'),
    link('API REST et MCP des notes du public', '/api'),
    link('Exemple de notes IMDb par épisode', '/v1/audience/series-tt0903747?source=IMDb&season=1'),
    link('Schéma OpenAPI', '/openapi.json'),
    link('Offres et tarifs', '/pricing'),
    link('Comparer des titres', '/compare'),
    '',
    'Le score global donne le même poids à chaque source de notes sur 10. Les pourcentages d’avis positifs restent distincts. Un épisode sans note ne vaut pas zéro. Les membres de Watch Peak attribuent une note sur 10 à chaque titre ou épisode de leur choix.',
    '',
    '## Collections',
    '',
    ...kinds.flatMap((k) => [
      link(labels[k], categoryPath(k)),
      link(categoryTitle(k, true), categoryPath(k, true)),
    ]),
    '',
    '## Fiches de la sélection',
    '',
    ...picks.map((t) => link(t.name + ' (' + singular[t.kind] + ')', titlePath(t))),
    '',
  ].join('\n')
}
