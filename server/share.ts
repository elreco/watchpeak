import { readFileSync, existsSync } from 'node:fs'
import { language, translator, type Locale } from '../shared/locale.ts'
import logos from '../shared/logos.json' with { type: 'json' }
import { Resvg } from '@resvg/resvg-js'
import { fileURLToPath } from 'node:url'
import { aggregate, scoreText, singular, type Title } from '../shared/model.ts'
import { points, analyze, band, bands, code } from '../shared/analytics.ts'
import { scope } from '../shared/share.ts'

const images = new Map<string, string>()
function sourceIcon(source: string, x: number, by: number, size: number) {
  const icon = logos[source.split(' ')[0] as keyof typeof logos]
  if (icon?.path)
    return (
      '<path transform="translate(' +
      x +
      ' ' +
      (by - size * 0.58) +
      ') scale(' +
      size / 20 +
      ')" fill="' +
      (source === 'Steam' ? white : icon.fill) +
      '" d="' +
      icon.path +
      '"/>'
    )
  if (source === 'Watch Peak')
    return (
      '<path transform="translate(' +
      x +
      ' ' +
      (by - size * 0.55) +
      ') scale(' +
      size / 31 +
      ')" fill="' +
      lavender +
      '" d="M1 30 13 9l4.8 8.4L10.6 30ZM14 30 27.5 6 41 30h-9.6l-3.9-7.3-3.9 7.3Z"/>'
    )
  if (source === 'AlloCiné' || source === 'AlloCiné presse') source = 'allocine'
  if (source !== 'TVmaze' && source !== 'RAWG' && source !== 'allocine') return ''
  const filename = source.toLowerCase() + '.png'
  if (!images.has(source)) {
    const relative = new URL('../public/sources/' + filename, import.meta.url)
    const file = existsSync(relative)
      ? relative
      : new URL('../dist/sources/' + filename, import.meta.url)
    if (!existsSync(file)) return ''
    images.set(source, readFileSync(file).toString('base64'))
  }
  return (
    '<image x="' +
    x +
    '" y="' +
    (by - size * 0.5) +
    '" width="' +
    (source === 'TVmaze' ? 3.16 : 1) * size +
    '" height="' +
    size +
    '" href="data:image/png;base64,' +
    images.get(source) +
    '"/>'
  )
}
const fonts = ['Regular', 'ExtraBold'].map((weight) =>
  fileURLToPath(new URL('./Figtree-' + weight + '.ttf', import.meta.url)),
)
const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const trim = (v: string, n: number) => ([...v].length > n ? [...v].slice(0, n - 1).join('') + '…' : v)
const lavender = '#b3a2ff',
  muted = '#bcc0dc',
  white = '#f7f8fb'
function ink(value: number | null) {
  const tone = band(value)
  if (!tone) return muted
  return tone[1] >= 2 && tone[1] <= 4 ? white : tone[3]
}
function label(
  x: number,
  y: number,
  text: string,
  size: number,
  color = white,
  bold = true,
  anchor = 'start',
) {
  return (
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="' +
    anchor +
    '" font-family="Figtree" font-size="' +
    size +
    '" font-weight="' +
    (bold ? 800 : 400) +
    '" fill="' +
    color +
    '">' +
    xml(text) +
    '</text>'
  )
}
function rect(x: number, y: number, w: number, h: number, r: number, fill: string) {
  return (
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" rx="' +
    r +
    '" fill="' +
    fill +
    '"/>'
  )
}
export function shareSVG(title: Title, params: URLSearchParams) {
  const tr = translator(language(params.get('lang')))
  const story = params.get('format') === 'story'
  const w = story ? 1080 : 1200,
    h = story ? 1920 : 630
  const { source, season, axes } = scope(params, title)
  const data = points(title.episodes, source, season)
  const stats = analyze(data)
  const top = [...stats.rated].sort((a, b) => b.v - a.v)[0]
  const episodic = !!data.length
  const score = episodic ? stats.avg : aggregate(title.ratings)
  const body: string[] = []
  const put = (...parts: string[]) => body.push(...parts)
  put(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '">',
    '<defs><radialGradient id="glow" cx="92%" cy="0%" r="98%"><stop stop-color="#4f418e"/><stop offset="70%" stop-color="#191a30"/><stop offset="100%" stop-color="#10121f"/></radialGradient></defs>',
    rect(0, 0, w, h, 0, 'url(#glow)'),
    '<g transform="translate(' +
      (w - 610) +
      ' ' +
      (story ? 1240 : 180) +
      ') scale(1 ' +
      (story ? 1.52 : 1) +
      ')"><path d="M0 450 211 115 308 262 478 12 640 274V450Z" fill="#9283fa" opacity=".09"/><path d="M90 450 211 263 309 412 480 154 640 408V450Z" fill="#9283fa" opacity=".11"/><path d="M395 450 480 316 570 450Z" fill="#9283fa" opacity=".15"/></g>',
  )
  const x = story ? 74 : 58,
    brandY = story ? 145 : 34
  put(
    '<g fill="' +
      lavender +
      '" transform="translate(' +
      x +
      ' ' +
      brandY +
      ') scale(' +
      (story ? 2 : 1.28) +
      ')"><path d="M1 30 13 9l4.8 8.4L10.6 30Z"/><path d="M14 30 27.5 6 41 30h-9.6l-3.9-7.3-3.9 7.3Z"/></g>',
    label(x + (story ? 100 : 67), brandY + (story ? 54 : 34), 'Watch Peak', story ? 50 : 35),
  )
  const titleWidth = story ? w - 2 * x : 850
  const name = trim(title.name, story ? 54 : 44)
  const size = Math.min(
    story ? 100 : 68,
    titleWidth /
      Math.max(
        1,
        [...name].reduce(
          (n, c) =>
            n + (/[MW@%]/.test(c) ? 0.97 : /[A-Z\d]/.test(c) ? 0.72 : /[ .il’]/.test(c) ? 0.32 : 0.58),
          0,
        ),
      ),
  )
  const sourceMark = source
    ? sourceIcon(source, x, (story ? 430 : 190) - (story ? 11 : 8), story ? 30 : 22)
    : ''
  if (sourceMark) put(sourceMark)
  const info = [
    tr(singular[title.kind]),
    title.year,
    season
      ? tr('Saison') + ' ' + season
      : episodic
        ? stats.seasons.length + ' ' + tr(stats.seasons.length === 1 ? 'saison' : 'saisons')
        : null,
    source === 'TVmaze' ? null : (source ?? (episodic ? tr('Toutes sources') : null)),
  ]
    .filter(Boolean)
    .join('   ·   ')
  put(
    label(x, story ? 368 : 147, name, size),
    label(
      x + (sourceMark ? (source === 'TVmaze' ? 3.6 : 1.75) * (story ? 30 : 22) : 0),
      story ? 430 : 190,
      info,
      story ? 32 : 24,
      muted,
      false,
    ),
  )
  const kx = story ? x : w - 60,
    ky = story ? 642 : 129
  put(
    label(kx, ky, scoreText(score), story ? 150 : 84, ink(score), true, story ? 'start' : 'end'),
    label(
      kx,
      ky + (story ? 52 : 41),
      episodic ? tr('Moyenne des épisodes') : tr('Score global'),
      story ? 32 : 21,
      muted,
      false,
      story ? 'start' : 'end',
    ),
  )
  if (story && top)
    put(
      label(w - x, 637, scoreText(top.v), 96, white, true, 'end'),
      label(w - x, 694, tr('Pic') + '  ·  ' + code(top), 32, muted, false, 'end'),
    )
  const y = story ? 826 : 238
  const available = story ? 570 : 252
  const right = w - x
  if (episodic) {
    const maxCols = story ? 12 : 22
    const transposed = axes === 'seasons'
    const bySeason = stats.seasons.map(({ row }) => new Map(row.map((p) => [p.e, p])))
    const rows = transposed
      ? [...new Set(data.map((p) => p.e))]
          .sort((a, b) => a - b)
          .map((e) => ({ s: e, row: bySeason.map((byEpisode) => byEpisode.get(e)) }))
      : stats.seasons
    const lines = rows.flatMap(({ s, row }) =>
      Array.from({ length: Math.ceil(row.length / maxCols) }, (_, i) => ({
        s,
        offset: i * maxCols,
        episodes: row.slice(i * maxCols, (i + 1) * maxCols),
      })),
    )
    const maxRows = story ? 11 : 7
    const visible = lines.slice(-maxRows)
    const cols = Math.max(...visible.map((line) => line.episodes.length))
    const left = x + (story ? 103 : 78)
    const gap = story ? 8 : 6
    const cellW = Math.min(story ? 140 : 120, (right - left + gap) / cols) - gap
    const cellH = Math.min(story ? 92 : 58, (available + gap) / visible.length) - gap
    const center = y + (available - (cellH + gap) * visible.length + gap) / 2
    visible.forEach(({ s, offset, episodes }, i) => {
      const rowY = center + i * (cellH + gap)
      put(
        label(
          x,
          rowY + cellH / 2 + (story ? 10 : 7),
          (transposed ? 'E' : 'S') +
            s +
            (offset ? '·' + (transposed ? stats.seasons[offset].s : episodes[0]?.e) : ''),
          offset ? (story ? 19 : 14) : story ? 26 : 19,
          muted,
        ),
      )
      episodes.forEach((p, j) => {
        if (!p) return
        const bx = left + j * (cellW + gap)
        const tone = band(p.v)
        const light = !tone || (tone[1] >= 2 && tone[1] <= 4)
        const fs = Math.min(story ? 28 : 20, cellH * 0.56, cellW * 0.48)
        put(
          rect(bx, rowY, cellW, cellH, story ? 9 : 6, tone?.[3] ?? '#35374a'),
          label(
            bx + cellW / 2,
            rowY + cellH / 2 + fs * 0.35,
            scoreText(p.v),
            fs,
            light ? white : '#071620',
            true,
            'middle',
          ),
        )
      })
    })
    const partial = visible.length < lines.length ? '   ·   ' + tr('Extrait') : ''
    const coverage = stats.rated.length + ' / ' + data.length + ' ' + tr('notés') + partial
    if (story) {
      put(label(x, 1490, coverage, 32, muted, false))
      bands
        .slice()
        .reverse()
        .forEach(([min, , , color], i) => {
          put(
            rect(x + i * 116, 1550, 106, 14, 7, color),
            label(x + i * 116, 1604, min ? min + '+' : '< 6', 27, muted),
          )
        })
    } else
      put(
        label(
          x,
          h - 60,
          (top ? tr('Pic') + '   ' + code(top) + '   ' + scoreText(top.v) + '     ·     ' : '') +
            coverage,
          23,
          muted,
        ),
      )
  } else {
    const rows = title.ratings.slice(0, story ? 8 : 5)
    const step = Math.min(story ? 99 : 59, available / Math.max(1, rows.length))
    const barX = story ? 410 : 385,
      barW = right - barX - (story ? 157 : 112)
    rows.forEach((r, i) => {
      const by = y + (available - rows.length * step) / 2 + step * (i + 0.5)
      const size = story ? 32 : 23
      const color = r.positive ? lavender : (band(r.value)?.[3] ?? muted)
      const icon = sourceIcon(r.source, x, by, size)
      if (icon) put(icon)
      put(
        r.source === 'TVmaze'
          ? ''
          : label(x + (icon ? size * 1.6 : 0), by + size * 0.35, trim(tr(r.source), 17), size),
        rect(barX, by - 9, barW, 18, 9, '#383953'),
        rect(barX, by - 9, (barW * r.value) / 10, 18, 9, color),
        label(
          right,
          by + size * 0.35,
          r.positive ? r.raw : scoreText(r.value),
          size,
          r.positive ? lavender : ink(r.value),
          true,
          'end',
        ),
      )
    })
    if (!rows.length)
      put(label(x, y + available / 2, tr('En attente des premiers votes'), story ? 42 : 27, muted))
    const count = title.ratings.length
    put(
      label(
        x,
        story ? 1520 : h - 60,
        count +
          ' ' +
          tr(count !== 1 ? 'sources' : 'source') +
          (count > rows.length ? '   ·   ' + tr('Extrait') : ''),
        story ? 38 : 23,
        muted,
      ),
    )
  }
  if (title.imdbDaily && !title.imdbDaily.personal && (!source || source === 'IMDb')) {
    put(
      label(
        x,
        h - (story ? 75 : 24),
        'IMDb · ' + tr('Mise à jour quotidienne') + ' · ' + title.imdbDaily.runDate,
        story ? 26 : 17,
        muted,
      ),
    )
  }
  const host = new URL(process.env.PUBLIC_URL || 'http://127.0.0.1:8080').hostname
  put(label(right, h - (story ? 145 : 60), host, story ? 34 : 23, lavender, true, 'end'), '</svg>')
  return body.join('')
}
export function renderCard(title: Title, params: URLSearchParams) {
  return new Resvg(shareSVG(title, params), {
    font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Figtree' },
  })
    .render()
    .asPng()
}

export function siteCard(locale: Locale = 'fr') {
  const slogans: Record<Locale, [string, string]> = {
    fr: ['Les notes de vos séries,', 'films, jeux et animés.'],
    en: ['Ratings for series,', 'films, games and anime.'],
    es: ['Notas de series, cine,', 'juegos y anime.'],
    de: ['Serien, Filme, Spiele', 'und Anime im Vergleich.'],
    it: ['Voti di serie, film,', 'giochi e anime.'],
    pt: ['Notas de séries, filmes,', 'jogos e animes.'],
  }
  const [first, second] = slogans[locale]
  const art = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">',
    '<defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="#10121f"/><stop offset="1" stop-color="#282247"/></linearGradient></defs>',
    rect(0, 0, 1200, 630, 0, 'url(#sky)'),
  ]
  art.push(
    '<g transform="translate(78 82) scale(2.2)" fill="#b3a2ff"><path d="M1 30 13 9l4.8 8.4L10.6 30Z"/><path d="M14 30 27.5 6 41 30h-9.6l-3.9-7.3-3.9 7.3Z"/></g>',
    label(187, 143, 'Watch Peak', 59),
  )
  art.push(label(80, 276, first, 74), label(80, 372, second, Math.min(76, 1390 / second.length)))
  const heights = [1, 1, 1, 2, 2, 3, 2, 1, 2, 3, 4, 5, 4, 3, 2, 1, 1, 2, 3, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5]
  heights.forEach((v, i) => {
    for (let j = 0; j < v; j++)
      art.push(rect(80 + 36 * i, 535 - j * 36, 30, 30, 5, bands[Math.max(0, 5 - j)]![3]))
  })
  art.push('</svg>')
  return new Resvg(art.join(''), {
    font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Figtree' },
  })
    .render()
    .asPng()
}
