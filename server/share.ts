import { readFileSync, existsSync } from 'node:fs'
import { language, type Locale } from '../shared/locale.ts'
import { Resvg } from '@resvg/resvg-js'
import { fileURLToPath } from 'node:url'
import type { Title } from '../shared/model.ts'
import { bands } from '../shared/analytics.ts'
import { pageNumber, shareModel, type Settings } from '../shared/shareData.ts'
import { fitSize, paintShare, type Canvas, type Art, ink as white } from '../shared/shareGraphic.ts'

const icons: Art = {}
for (const [name, file] of [
  ['TVmaze', 'tvmaze'],
  ['AlloCiné', 'allocine'],
  ['RAWG', 'rawg'],
] as const) {
  const relative = new URL('../public/sources/' + file + '.png', import.meta.url)
  const resource = existsSync(relative)
    ? relative
    : new URL('../dist/sources/' + file + '.png', import.meta.url)
  if (existsSync(resource))
    icons[name] = 'data:image/png;base64,' + readFileSync(resource).toString('base64')
}
const fonts = ['Figtree-Regular', 'Figtree-ExtraBold', 'PeakDisplay', 'PeakWide'].map((name) =>
  fileURLToPath(new URL('./' + name + '.ttf', import.meta.url)),
)
const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
function label(
  x: number,
  y: number,
  text: string,
  size: number,
  color = white,
  bold = true,
  anchor = 'start',
  wide = false,
) {
  return (
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="' +
    anchor +
    '" font-family="' +
    (wide ? 'Peak Wide' : bold ? 'Peak Display' : 'Figtree') +
    '" font-size="' +
    size +
    '" font-weight="' +
    (wide ? 800 : bold ? 750 : 400) +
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
export function shareSVG(
  title: Title,
  params: URLSearchParams,
  art: Art = {},
  settings?: Settings,
  time = 3,
) {
  const vertical = ['story', 'portrait'].includes(params.get('format') ?? '')
  const m = shareModel(
    title,
    params.toString(),
    language(params.get('lang')),
    vertical,
    pageNumber(params.get('page')),
  )
  const width = vertical ? 1080 : 1200,
    height = vertical ? 1920 : 630
  const body: string[] = [],
    defs: string[] = []
  const assets = { ...icons, ...art }
  const drawing: Canvas = {
    rect(...args) {
      body.push(rect(...args))
    },
    path(d, x, y, scale, color) {
      body.push(`<path d="${d}" transform="translate(${x} ${y}) scale(${scale})" fill="${color}"/>`)
    },
    has: (key) => !!assets[key],
    image(key, x, y, w, h, r) {
      const src = assets[key]
      if (!src || !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(src)) return
      const id = 'crop' + defs.length
      defs.push(`<clipPath id="${id}">${rect(x, y, w, h, r, 'white')}</clipPath>`)
      body.push(
        `<image x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#${id})" preserveAspectRatio="${!vertical && key === 'banner' ? 'xMidYMin' : 'xMidYMid'} slice" href="${src}"/>`,
      )
    },
    wash(x, y, w, h, across, stops) {
      const id = 'blend' + defs.length
      defs.push(
        `<linearGradient id="${id}" x2="${across ? 1 : 0}" y2="${across ? 0 : 1}">${stops.map(([offset, color, opacity]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('')}</linearGradient>`,
      )
      body.push(rect(x, y, w, h, 0, 'url(#' + id + ')'))
    },
    text(value, x, y, max, size, color = white, align = 'left', bold = true, wide = false) {
      const fs = fitSize(value, max, size, wide)
      if (fs > 0 && value)
        body.push(
          label(
            x,
            y + 0.35 * fs,
            value,
            fs,
            color,
            bold,
            align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start',
            wide,
          ),
        )
    },
    enter(at, dy, draw) {
      const p = 1 - (1 - Math.max(0, Math.min(1, (time - at) / 0.48))) ** 3
      if (p <= 0) return
      if (p === 1) return draw()
      body.push('<g opacity="' + p + '" transform="translate(0 ' + (1 - p) * dy + ')">')
      draw()
      body.push('</g>')
    },
  }
  paintShare(
    drawing,
    m,
    vertical,
    settings ?? { theme: 'violet', hook: '', author: '', duration: 0 },
    new URL(process.env.PUBLIC_URL || 'https://watchpeak.app').hostname,
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`
}
export function renderCard(
  title: Title,
  params: URLSearchParams,
  art: Art = {},
  settings?: Settings,
  time = 3,
) {
  return new Resvg(shareSVG(title, params, art, settings, time), {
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
    label(187, 143, 'Watch Peak', 59, white, true, 'start', true),
  )
  const size = Math.min(fitSize(first, 960, 68, true), fitSize(second, 818, 68, true))
  art.push(
    label(80, 252, first, size, white, true, 'start', true),
    label(80, 333, second, size, white, true, 'start', true),
  )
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
