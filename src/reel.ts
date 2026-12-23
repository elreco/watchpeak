import { aggregate, scoreText, singular, type Title } from '../shared/model.ts'
import { band, code, points, analyze } from '../shared/analytics.ts'
import { scope } from '../shared/share.ts'
import { translator, type Locale } from '../shared/locale.ts'

export const palettes = {
  violet: ['#b8a2ff', '#7561ff', '#15122b', '#89f4dc'],
  lagoon: ['#72f1cf', '#0b9ba8', '#08272a', '#a8c9ff'],
  rose: ['#ffacc8', '#b952ad', '#2c1227', '#d6c6ff'],
} as const
export type Palette = keyof typeof palettes
export const width = 1080,
  height = 1920,
  fps = 30

export function reelModel(title: Title, search: string, locale: Locale) {
  const tr = translator(locale)
  const { season, source } = scope(new URLSearchParams(search), title)
  const data = points(title.episodes, source, season)
  const { avg, rated, seasons } = analyze(data)
  const top = rated.length ? rated.reduce((a, b) => (a.v >= b.v ? a : b)) : null
  const score = top ? avg : aggregate(title.ratings)
  const percent = score == null ? title.ratings.find((r) => r.positive) : undefined
  const split = seasons.length > 7 || seasons.some((s) => s.row.length > 18) || seasons.length === 1
  const sample = data.slice(-72)
  const rows = split
    ? Array.from({ length: Math.ceil(sample.length / 12) }, (_, i) => sample.slice(i * 12, i * 12 + 12))
    : seasons.map((s) => s.row)
  const shown = split ? sample.length : data.length
  const sources = title.ratings
    .slice(0, 7)
    .map((r) => ({ name: tr(r.source), v: r.value, score: r.positive ? r.raw : scoreText(r.value) }))
  return {
    title: title.name,
    score,
    percent: percent?.raw,
    value: percent?.value ?? score,
    label: percent?.source ?? tr(top ? 'Moyenne des épisodes' : 'Score global'),
    caption: [
      tr(singular[title.kind]),
      season ? tr('Saison') + ' ' + season : title.year,
      top ? source : null,
    ]
      .filter(Boolean)
      .join('   /   '),
    rows: rows.map((row) => row.map(({ s, e, v }) => ({ s, e, v }))),
    split,
    best: top ? code(top) : null,
    top: top ? code(top) + '   ·   ' + scoreText(top.v) : null,
    detail: top ? tr('Meilleur épisode') : tr('Les notes par plateforme'),
    count: top
      ? shown < data.length
        ? shown + ' / ' + data.length + '  ·  ' + code(sample[0]) + ' – ' + code(sample.at(-1)!)
        : rated.length + ' / ' + data.length + ' ' + tr('Épisodes notés').toLowerCase()
      : (sources.length < title.ratings.length ? sources.length + ' / ' : '') +
        title.ratings.length +
        ' ' +
        tr(title.ratings.length === 1 ? 'source' : 'sources'),
    sources,
    none: tr('Sans note'),
    daily:
      title.imdbDaily &&
      (top
        ? (!source || source === 'IMDb') && rated.some((r) => r.scores.IMDb != null)
        : sources.some((r) => r.name === 'IMDb'))
        ? 'IMDb · ' + title.imdbDaily.runDate
        : '',
    available: !title.imdbDaily?.personal && !!(top || (!source && !season && sources.length)),
  }
}
export type Reel = ReturnType<typeof reelModel> & {
  theme: Palette
  hook: string
  author: string
  duration: number
}

const clamp = (t: number) => Math.max(0, Math.min(1, t))
export function drawReel(c: CanvasRenderingContext2D, m: Reel, t: number) {
  const [primary, color, base, secondary] = palettes[m.theme]
  const white = '#fbfbff',
    muted = '#c5c6db'
  const start = (delay: number, speed = 0.64) => 1 - (1 - clamp((t - delay) / speed)) ** 3
  const swing = Math.sin((t * Math.PI * 2) / m.duration)
  function box(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
    c.fillStyle = fill
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  function font(size: number, weight = 760) {
    c.font = weight + ' ' + size + 'px Figtree, system-ui, sans-serif'
  }
  function text(
    value: string,
    x: number,
    y: number,
    max: number,
    size: number,
    fill = white,
    weight = 760,
    align: CanvasTextAlign = 'left',
  ) {
    font(size, weight)
    const length = c.measureText(value).width
    if (length > max) font(Math.max(size * 0.55, (size * max) / length), weight)
    c.fillStyle = fill
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(value, x, y, max)
  }
  function rise(p: number, dy: number, render: () => void) {
    if (!p) return
    c.save()
    c.globalAlpha *= p
    c.translate(0, (1 - p) * dy)
    render()
    c.restore()
  }
  function logo(x: number, y: number, scale: number, fill: string) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    c.fillStyle = fill
    for (const path of [
      [
        [1, 30],
        [13, 9],
        [17.8, 17.4],
        [10.6, 30],
      ],
      [
        [14, 30],
        [27.5, 6],
        [41, 30],
        [31.4, 30],
        [27.5, 22.7],
        [23.6, 30],
      ],
    ]) {
      c.beginPath()
      for (const [a, b] of path) c.lineTo(a, b)
      c.closePath()
      c.fill()
    }
    c.restore()
  }
  c.save()
  c.scale(c.canvas.width / width, c.canvas.height / height)
  const backdrop = c.createLinearGradient(130, 20, 900, 1970)
  backdrop.addColorStop(0, base)
  backdrop.addColorStop(0.58, '#090b18')
  backdrop.addColorStop(1, base)
  c.fillStyle = backdrop
  c.fillRect(0, 0, width, height)
  const glow = c.createRadialGradient(910 + 120 * swing, 250, 10, 910, 300, 860)
  glow.addColorStop(0, color + '9c')
  glow.addColorStop(1, color + '00')
  c.fillStyle = glow
  c.fillRect(0, 0, width, height)
  logo(-90 + 35 * swing, -130, 36, primary + '13')
  for (let x = 28; x < width; x += 42)
    for (let y = 26; y < height; y += 42) {
      c.fillStyle = '#ffffff18'
      c.fillRect(x, y, 2, 2)
    }
  for (let i = 0; i < 14; i++) {
    const h = 65 + Math.sin(i * 0.62 + t * 1.25) * 46 + i * 10
    box(72 * i, 1910 - h, 56, h + 10, 14, primary + '10')
  }
  rise(start(0), -72, () => {
    logo(84, 140, 2.1, primary)
    text('Watch Peak', 193, 181, 406, 50, white, 830)
    text(
      m.author.trim().replace(/^@*/, '@').replace(/^@$/, ''),
      966,
      181,
      360,
      38,
      primary,
      680,
      'right',
    )
  })
  rise(start(0.1), 94, () => {
    text((m.hook.trim() || m.caption).toUpperCase(), 88, 329, 873, 39, secondary, 810)
    const words = m.title.split(' ')
    font(122, 880)
    if (words.length > 1 && c.measureText(m.title).width > 992) {
      const half = words
        .slice(1)
        .map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
        .sort((a, b) => Math.max(...a.map((v) => v.length)) - Math.max(...b.map((v) => v.length)))[0]
      half.forEach((s, i) => text(s, 80, 440 + i * 112, 898, 118, white, 880))
    } else text(m.title, 80, 473, 898, 145, white, 875)
    if (m.hook.trim()) text(m.caption, 89, 646, 862, 39, muted, 610)
  })
  rise(start(0.46), 72, () => {
    box(76, 735, 878, 258, 58, '#ffffff0d')
    const x = 219,
      y = 864
    const p = start(0.6, 1.56)
    c.lineWidth = 17
    c.lineCap = 'round'
    const ring = (amount: number, stroke: string) => {
      c.strokeStyle = stroke
      c.beginPath()
      c.arc(x, y, 95, -Math.PI / 2, Math.PI * (2 * amount - 0.5))
      c.stroke()
    }
    ring(1, '#ffffff1a')
    if (m.value != null) ring(m.value * 0.1 * p, primary)
    text(
      m.percent ?? scoreText(m.score === null ? null : m.score * p),
      x,
      y + 4,
      161,
      m.percent ? 54 : 78,
      white,
      860,
      'center',
    )
    text(m.label, 372, 824, 527, 51, white, 795)
    text(m.count, 372, 904, 534, 35, muted, 590)
  })
  rise(start(0.85), 40, () => {
    text(m.detail, 88, 1089, 560, 39, muted, 670)
    if (m.top) text(m.top, 956, 1089, 307, 45, secondary, 790, 'right')
  })
  if (m.top) {
    const n = Math.max(...m.rows.map((r) => r.length))
    const step = Math.min(77, Math.floor(748 / n))
    const dy = Math.min(89, Math.floor(346 / m.rows.length))
    const compact = m.split || n > 12
    m.rows.forEach((row, i) => {
      const y = 1158 + i * dy
      rise(start(1.05 + i * 0.13), 32, () => {
        text(
          m.split ? code(row[0]) : 'S' + row[0].s,
          88,
          y + (dy - 8) / 2,
          m.split ? 119 : 82,
          compact ? 26 : 34,
          muted,
        )
      })
      row.forEach(({ v }, j) => {
        const h = dy - 8,
          w = step - 7,
          x = (m.split ? 221 : 187) + j * step
        rise(start(1.1 + i * 0.12 + j * 0.053, 0.5), 48, () => {
          const b = band(v)
          box(x, y, w, h, Math.min(15, h * 0.22), b?.[3] ?? '#ffffff15')
          if (m.best === code(row[j])) {
            c.strokeStyle = white
            c.lineWidth = 4
            c.stroke()
          }
          if (w > 47 && h > 36)
            text(
              scoreText(v),
              x + w / 2,
              y + h / 2 + 2,
              w - 6,
              Math.min(32, w * 0.5),
              !b || [2, 3, 4].includes(b[1]) ? white : '#071323',
              815,
              'center',
            )
        })
      })
    })
  } else {
    const step = Math.min(88, Math.floor(350 / m.sources.length))
    m.sources.forEach((s, i) => {
      const y = 1178 + i * step
      rise(start(1 + i * 0.16), 60, () => {
        text(s.name, 88, y, 285, 37, white, 690)
        box(400, y - 11, 416, 22, 12, '#ffffff19')
        box(
          400,
          y - 11,
          416 * clamp(s.v * 0.1) * start(1 + i * 0.16, 0.91),
          22,
          12,
          band(s.v)?.[3] ?? primary,
        )
        text(s.score, 957, y, 127, 40, white, 820, 'right')
      })
    })
  }
  rise(start(2.07), 44, () => {
    box(89, 1558, 865, 2, 1, '#ffffff2c')
    text('watchpeak.app', 88, 1626, 453, 41, primary, 800)
    if (m.daily) text(m.daily, 957, 1626, 380, 28, muted, 600, 'right')
  })
  c.restore()
}
