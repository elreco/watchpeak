import { isSocialPath } from '../shared/social.ts'
import { translator, localURL, locales, languages } from '../shared/locale.ts'
import { labels, mergeCommunity, singular, scoreText, type Title } from '../shared/model.ts'
import {
  episodeLeaders,
  overview,
  personPath,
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
  type DailyItem,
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
    'Watch Peak — Notes par épisode, films, jeux vidéo et animés',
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
  '/studio': ['Studio de partage | Watch Peak', 'Studio de partage'],
  '/install': [
    'Installer Watch Peak sur iPhone, Android et ordinateur',
    'Ajoute Watch Peak à ton écran d’accueil et garde tes grilles de notes à portée de main, même sans connexion.',
  ],
  '/workspace': ['Mon espace | Watch Peak', 'Mon espace'],
  '/poll': ['Vote de la communauté | Watch Peak', 'Vote de la communauté'],
  '/watchlist': ['Ma liste | Watch Peak', 'Vos titres enregistrés sur Watch Peak.'],
  '/auth/callback': ['Connexion | Watch Peak', 'Retour de connexion à Watch Peak.'],
  '/design-system': ['Design system | Watch Peak', 'Composants de Watch Peak.'],
}
export const isPublic = ({ path, status, person, reference }: PageData) =>
  status === 200 &&
  !reference &&
  !otherPaths.includes(path) &&
  !isSocialPath(path) &&
  (!person || !!person.credits.length)
const collectionTitles = {
  series: ['Notes des séries par épisode et saison', 'Séries les mieux notées par le public'],
  movie: ['Notes des films par les spectateurs', 'Films les mieux notés par les spectateurs'],
  game: ['Notes des jeux vidéo et avis Steam', 'Jeux les mieux évalués sur Steam'],
  anime: ['Notes des animés par épisode', 'Animés les mieux notés par le public'],
}
function metadata(page: PageData) {
  const { path, status } = page
  if (page.reference)
    return [page.reference.name + ' | Watch Peak', page.reference.synopsis || page.reference.name]
  if (page.person && status === 200) {
    const tr = translator(page.locale)
    const { name, credits } = page.person
    const films = credits
      .slice(0, 3)
      .map((c) => c.name)
      .join(', ')
    return [
      name + ' — ' + tr('Filmographie sélective') + ' | Watch Peak',
      tr('Films et séries avec {name}').replace('{name}', () => name) +
        (films ? ' · ' + films : '') +
        '. ' +
        tr('Retrouve les notes du public, le détail par source et les épisodes les mieux notés.'),
    ]
  }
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
        branded(tr(collectionTitles[kind][rank ? 1 : 0])),
        tr(categoryTitle(kind, rank)) +
          ' · ' +
          tr(
            rank
              ? 'Le classement évolue avec les notes des plateformes et les notes Watch Peak. Choisis une source pour comparer ses résultats.'
              : topics[kind],
          ),
      ]
    if (
      path === '/' ||
      path === '/api' ||
      path === '/install' ||
      path === '/compare' ||
      path === '/methodology' ||
      path === '/pricing'
    )
      return [tr(copy[path][0]), tr(copy[path][1])]
    const text =
      path === '/studio'
        ? 'Studio de partage'
        : path === '/poll'
          ? 'Vote de la communauté'
          : path === '/workspace'
            ? 'Mon espace'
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
      collectionTitles[kind][rank ? 1 : 0] + ' | Watch Peak',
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
      alternateName: 'WatchPeak',
      logo: origin + '/apple-touch-icon.png',
      sameAs: ['https://github.com/elreco/watchpeak'],
    },
    {
      '@type': 'WebSite',
      ...website,
      name: 'Watch Peak',
      alternateName: 'WatchPeak',
      inLanguage: locales.map((l) => languages[l].tag),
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
  if (page.person) {
    const p = page.person
    const entity = origin + personPath(p.id) + '#person'
    nodes.push({
      '@type': 'Person',
      '@id': entity,
      name: p.name,
      url,
      image: p.photo,
      sameAs: ['https://www.themoviedb.org/person/' + p.id],
    })
    doc.mainEntity = { '@id': entity }
    doc.mentions = {
      '@type': 'ItemList',
      name: tr('Filmographie sélective'),
      numberOfItems: p.credits.length,
      itemListElement: p.credits.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        url: origin + localURL(c.path, page.locale),
      })),
    }
    crumbs.push({ name: p.name, item: url })
  } else if (page.title) {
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
      ...(t.poster ? { image: new URL(t.poster, origin).href } : {}),
      ...(t.originalName && t.originalName !== t.name ? { alternateName: t.originalName } : {}),
      ...(t.cast?.length
        ? {
            actor: t.cast.map((p) => ({
              '@type': 'Person',
              '@id': origin + personPath(p.id) + '#person',
              name: p.name,
              url: origin + localURL(personPath(p.id), page.locale),
            })),
          }
        : {}),
      ...(t.genres.length ? { genre: t.genres } : {}),
      ...(external.length ? { sameAs: [...new Set(external)] } : {}),
    }
    if (t.episodes.length) {
      // A selected season or a partial grid is not a reliable count of all released episodes.
      const bySeason = Object.groupBy(t.episodes, (e) => e.s)
      const leaders = episodeLeaders(t)
      data.containsSeason = Object.keys(bySeason)
        .slice(0, 50)
        .map((s) => ({
          '@type': 'TVSeason',
          seasonNumber: Number(s),
          name: t.name + ' — ' + tr('Saison') + ' ' + s,
          url: origin + localURL(path + '?season=' + s, page.locale),
          ...(leaders.length === 3 && leaders.some((e) => e.s === Number(s))
            ? {
                episode: leaders
                  .filter((e) => e.s === Number(s))
                  .map((e) => ({
                    '@type': 'TVEpisode',
                    episodeNumber: e.e,
                    name: e.name || tr('Épisode') + ' ' + e.e,
                    partOfSeries: { '@id': entity },
                  })),
              }
            : {}),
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
        path === '/install'
          ? 'Installer Watch Peak'
          : path === '/compare'
            ? 'Comparer des titres'
            : path === '/pricing'
              ? 'Offres et tarifs'
              : path === '/methodology'
                ? 'Sources et méthode'
                : 'API et MCP',
      ),
      item: url,
    })
  if (path === '/api')
    doc.mainEntity = {
      '@type': 'WebAPI',
      name: 'Watch Peak REST API',
      url,
      documentation: origin + '/openapi.json',
      provider: publisher,
      description,
      subjectOf: {
        '@type': 'SoftwareSourceCode',
        name: 'Watch Peak',
        codeRepository: 'https://github.com/elreco/watchpeak',
        programmingLanguage: 'TypeScript',
        license: 'https://github.com/elreco/watchpeak/blob/main/LICENSE',
      },
    }
  if (crumbs.length > 1)
    doc.breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
    }
  nodes.push(doc)
  return { '@context': 'https://schema.org', '@graph': nodes }
}
function alternatives(origin: string, path: string) {
  return [
    ...locales.map((l) => ({ tag: l === 'pt' ? 'pt-BR' : l, href: origin + localURL(path, l) })),
    { tag: 'x-default', href: origin + path },
  ]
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
  for (const { tag, href } of alternatives(origin, path))
    tags.push('<link rel="alternate" hreflang="' + tag + '" href="' + xml(href) + '" />')
  for (const locale of locales)
    if (locale !== (page.locale ?? 'fr'))
      tags.push(
        '<meta property="og:locale:alternate" content="' +
          languages[locale].tag.replace('-', '_') +
          '" />',
      )
  if (path === '/api' || path === '/')
    tags.push(
      '<link rel="service-desc" type="application/json" href="' + xml(origin) + '/openapi.json" />',
    )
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

export function sitemap(origin: string, daily: readonly DailyItem[] = []) {
  // Admit only public titles from the verified chart, never member activity or raw search terms.
  const paths = [...indexPaths]
  for (const item of daily) {
    if (
      !/^(movie|series)-tt\d{7,10}$/.test(item.id) ||
      !item.votes ||
      !item.year ||
      Number(item.year) > new Date().getUTCFullYear()
    )
      continue
    const path = titlePath(item)
    if (!paths.includes(path)) paths.push(path)
  }
  const entries = paths.flatMap((path) => {
    const alt = alternatives(origin, path)
    const links = alt
      .map(
        ({ tag, href }) =>
          '    <xhtml:link rel="alternate" hreflang="' + tag + '" href="' + xml(href) + '" />',
      )
      .join('\n')
    return alt
      .filter((a) => a.tag !== 'x-default')
      .map(({ href }) => '  <url>\n    <loc>' + xml(href) + '</loc>\n' + links + '\n  </url>')
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n')
}
export function robots(origin: string) {
  return [
    'User-agent: *',
    'User-agent: OAI-SearchBot',
    'User-agent: Bingbot',
    'User-agent: Googlebot',
    'User-agent: PerplexityBot',
    'User-agent: Claude-SearchBot',
    'User-agent: Applebot',
    'User-agent: DuckDuckBot',
    'User-agent: ChatGPT-User',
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
    '> Compare audience ratings for TV shows, films, video games and anime. Watch Peak displays ratings by source, episode heatmaps, season statistics and member scores.',
    '',
    '## How to read and cite a score',
    '',
    'Link to the title in the reader’s language. Identify the platform for a single-source rating. The overall score gives each available source on a 10-point scale equal weight. The Watch Peak community rating is the mean of member ratings only. Counts refer to ratings on each platform, not unique people across services.',
    '',
    'Episode scores average the available ratings for that episode. Missing ratings do not count as zero. Steam positive review percentages stay separate. Trending positions indicate popularity, not audience scores.',
    '',
    link('Scoring method and source coverage', '/methodology?lang=en'),
    link('Compare up to five titles', '/compare?lang=en'),
    link('REST API and Model Context Protocol server', '/api?lang=en'),
    link('OpenAPI schema', '/openapi.json'),
    link('Plans and usage limits', '/pricing?lang=en'),
    '- [Open-source code](https://github.com/elreco/watchpeak)',
    '',
    '## Languages',
    '',
    ...locales.map((l) => link(languages[l].name, localURL('/', l))),
    '',
    '## Collections',
    '',
    ...kinds.flatMap((k) => [
      link(translator('en')(labels[k]), localURL(categoryPath(k), 'en')),
      link(translator('en')(categoryTitle(k, true)), localURL(categoryPath(k, true), 'en')),
    ]),
    '',
    '## Selected titles',
    '',
    ...picks.map((t) => link(t.name + ' (' + translator('en')(singular[t.kind]) + ')', titlePath(t))),
    '',
  ].join('\n')
}
