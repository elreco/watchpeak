import { band, bands, code } from './analytics.ts'
import { translator } from './locale.ts'
import { scoreText } from './model.ts'
import { ratingTone, tileDimensions } from './ratingTile.ts'
import { palettes, type Settings, type ShareModel, type GridPage } from './shareData.ts'
import logos from './logos.json' with { type: 'json' }

export const ink = '#f8f9ff',
  muted = '#bac1d5',
  floor = '#0d0f1b'
export const mark = 'M1 30 13 9l4.8 8.4L10.6 30ZM14 30 27.5 6 41 30h-9.6l-3.9-7.3-3.9 7.3Z'
export type Align = 'left' | 'center' | 'right'
export type Asset = 'poster' | 'banner' | 'TVmaze' | 'AlloCiné' | 'RAWG'
export type Art = Partial<Record<Asset, string>>
export type Canvas = {
  has: (name: Asset) => boolean
  image: (name: Asset, x: number, y: number, w: number, h: number, r: number) => void
  wash: (
    x: number,
    y: number,
    w: number,
    h: number,
    across: boolean,
    stops: [number, string, number][],
  ) => void
  rect: (x: number, y: number, w: number, h: number, r: number, fill: string) => void
  path: (d: string, x: number, y: number, scale: number, color: string) => void
  text: (
    value: string,
    x: number,
    y: number,
    max: number,
    size: number,
    color?: string,
    align?: Align,
    bold?: boolean,
    wide?: boolean,
  ) => void
  enter: (at: number, dy: number, draw: () => void) => void
}

export function textUnits(value: string) {
  return Array.from(value).reduce(
    (n, c) =>
      n +
      (/[MW@%]/.test(c)
        ? 0.98
        : /[A-Z0-9]/.test(c)
          ? 0.68
          : /[ .il’:,·|]/.test(c)
            ? 0.31
            : /[\u3000-\u9fff]/.test(c)
              ? 1
              : 0.555),
    0,
  )
}
export function fitSize(value: string, max: number, size: number, wide = false) {
  return Math.min(size, max / Math.max(1, textUnits(value) * (wide ? 1.18 : 1)))
}
function headline(name: string, max: number, size: number) {
  const words = name.trim().split(/\s+/)
  if (fitSize(name, max, size, true) > size * 0.76 || words.length < 2) return [name]
  let parts = [name],
    min = Infinity
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const width = Math.max(...pair.map(textUnits))
    if (width < min) {
      parts = pair
      min = width
    }
  }
  return parts
}
const logoColor: Record<string, string> = {
  Steam: '#e2efff',
  TMDB: '#66dbea',
  Trakt: '#ff5059',
  IGDB: '#ba9bf4',
  Metacritic: '#ffcb5b',
  MyAnimeList: '#a2bdff',
}
function sourceMark(
  d: Canvas,
  name: string,
  label: string,
  x: number,
  y: number,
  max: number,
  h: number,
) {
  const key = name.split(' ')[0]
  if (name === 'TVmaze' && d.has('TVmaze')) {
    const w = Math.min(max, 3.15 * h)
    d.image('TVmaze', x, y - w / 6.3, w, w / 3.15, 0)
    return
  }
  const icon = logos[key as keyof typeof logos]
  const size = Math.min(h, max * 0.42)
  let after = 0
  if (name === 'Watch Peak') {
    d.path(mark, x, y - size * 0.59, size / 31, '#bba9ff')
    after = size * 1.52
  } else if ((key === 'RAWG' || key === 'AlloCiné') && d.has(key)) {
    d.image(key, x, y - size / 2, size, size, 3)
    after = size * 1.24
  } else if (icon?.path) {
    d.path(icon.path, x, y - size / 2, size / 24, logoColor[key] ?? icon.fill)
    after = size * 1.27
  }
  d.text(label, x + after, y, max - after, h * 0.94, name === 'TVmaze' ? '#65d7c6' : ink)
}
function drawGrid(
  d: Canvas,
  grid: GridPage,
  x: number,
  y: number,
  w: number,
  h: number,
  vert: boolean,
  best: string | null,
) {
  const across = grid.across
  const gap = vert ? 7 : 5
  const gutter = vert ? 21 : 15
  const panelWidth = (w - gutter * (across - 1)) / across
  const stacked = across === 1 ? grid.panels.length : 1
  const panelHeight = (h - (stacked - 1) * gutter) / stacked
  const maxCols = Math.max(1, ...grid.panels.map((p) => p.columns.length))
  const maxRows = Math.max(1, ...grid.panels.map((p) => p.lines.length))
  const rowHead = Math.min(
    panelWidth * 0.27,
    (vert ? 61 : 47) +
      Math.max(0, ...grid.panels.flatMap((p) => p.lines.map((l) => l.label.length - 3))) *
        (vert ? 11 : 8),
  )
  const header = vert ? 36 : 24
  // Use one pitch for the entire page, including empty cells and the last partial panel.
  const cell = Math.min(
    vert ? 125 : 78,
    (panelWidth - rowHead + gap) / maxCols - gap,
    (panelHeight - header + gap) / maxRows - gap,
  )
  const pitch = cell + gap
  const blockWidth = rowHead + maxCols * pitch - gap
  const blockHeight = header + maxRows * pitch - gap
  const startX = x + (w - blockWidth * across - gutter * (across - 1)) / 2
  const startY = y + (h - blockHeight * stacked - gutter * (stacked - 1)) / 2
  const { radius, valueSize } = tileDimensions(cell)
  const axisSize = Math.min(vert ? 26 : 18, cell * 0.39)
  grid.panels.forEach((p, k) => {
    const left = startX + (k % across) * (blockWidth + gutter)
    const top = startY + Math.floor(k / across) * (blockHeight + gutter)
    const cx = (i: number) => left + rowHead + i * pitch
    const delay = 0.46 + k * 0.12
    d.enter(delay, 12, () => {
      p.columns.forEach((label, i) =>
        d.text(label, cx(i) + cell / 2, top + header * 0.38, cell, axisSize, muted, 'center'),
      )
    })
    p.lines.forEach(({ label, cells }, r) => {
      const cy = top + header + r * pitch
      const t = delay + (0.45 * r) / maxRows
      d.enter(t, 12, () => d.text(label, left, cy + cell / 2, rowHead - gap, axisSize, muted))
      cells.forEach((c, j) => {
        const left = cx(j)
        d.enter(t + (0.32 * j) / maxCols, 18, () => {
          if (!c) {
            d.rect(left, cy, cell, cell, radius, '#171a29')
            return
          }
          const tone = ratingTone(c.v)
          const edge = best === code(c) ? (vert ? 3 : 2) : 0
          if (edge) d.rect(left - edge, cy - edge, cell + 2 * edge, cell + 2 * edge, radius + edge, ink)
          else
            d.rect(
              left - 0.8,
              cy - 0.8,
              cell + 1.6,
              cell + 1.6,
              radius + 0.8,
              tone.level ? '#ffffff30' : '#697089',
            )
          d.rect(left, cy, cell, cell, radius, tone.fill)
          d.text(scoreText(c.v), left + cell / 2, cy + cell / 2, cell - 5, valueSize, tone.ink, 'center')
        })
      })
    })
  })
}
function legend(d: Canvas, left: number, y: number, w: number, vertical: boolean) {
  const step = w / bands.length
  const h = vertical ? 10 : 6
  ;[...bands].reverse().forEach(([min, , , color], i) => {
    d.rect(left + step * i, y, step - 5, h, h / 2, color)
    d.text(
      min ? min + '+' : '< 6',
      left + step * (i + 0.5) - 2,
      y + (vertical ? 37 : 21),
      step - 4,
      vertical ? 23 : 15,
      muted,
      'center',
    )
  })
}

function singleRating(
  d: Canvas,
  a: ShareModel['sources'][number],
  x: number,
  w: number,
  v: boolean,
  color: string,
) {
  const y = v ? 1180 : 302
  const inset = v ? 44 : 34
  const left = x + inset,
    width = w - 2 * inset
  const top = y + (v ? 91 : 54)
  const line = y + (v ? 202 : 130)
  const h = v ? 32 : 22
  d.enter(0.44, 18, () => {
    d.rect(x, y, w, v ? 345 : 222, v ? 36 : 24, '#1b1e30')
    sourceMark(d, a.name, a.label, left, top, width * 0.6, v ? 62 : 40)
    d.text(a.votes, left + width, top, width * 0.38, v ? 36 : 26, muted, 'right')
  })
  d.enter(0.61, 13, () => {
    d.rect(left, line, width, h, h / 2, '#35394e')
    d.rect(left, line, width * Math.min(1, Math.max(0, a.v / 10)), h, h / 2, color)
    for (let n = 0; n <= 10; n += 2) {
      const label = a.positive ? n * 10 + '%' : String(n)
      const align = n === 0 ? 'left' : n === 10 ? 'right' : 'center'
      d.text(
        label,
        left + (width * n) / 10,
        line + h + (v ? 50 : 30),
        width / 7,
        v ? 32 : 22,
        muted,
        align,
      )
    }
  })
}

// Keep the chart clear of Instagram's right-hand controls and caption area.
function paintReel(d: Canvas, m: ShareModel, settings: Settings) {
  const [accent, , base, mint] = palettes[settings.theme]
  const tr = translator(m.locale)
  const left = 60,
    right = 930,
    width = right - left
  const hero = m.stats ? 570 : 780
  d.rect(0, 0, 1080, 1920, 0, floor)
  d.wash(0, 0, 1080, 1920, false, [
    [0, base, 1],
    [0.65, floor, 1],
    [1, base, 1],
  ])
  if (d.has('banner') || d.has('poster')) {
    d.image(d.has('banner') ? 'banner' : 'poster', 0, 0, 1080, hero, 0)
    d.wash(0, 0, 1080, hero, false, [
      [0, floor, 0.28],
      [0.29, floor, 0.1],
      [0.54, floor, 0.72],
      [1, floor, 1],
    ])
  }
  const lines = headline(m.title, width, 87)
  const font = Math.min(
    lines.length === 2 ? 72 : 87,
    ...lines.map((line) => fitSize(line, width, 87, true)),
  )
  const y = hero - 145
  d.enter(0, 15, () => {
    if (settings.hook.trim())
      d.text(
        settings.hook.trim(),
        left,
        y - (lines.length === 2 ? font : font * 0.55) - 48,
        width,
        37,
        mint,
      )
    lines.forEach((part, i) =>
      d.text(
        part,
        left,
        y + (i - (lines.length - 1) / 2) * font * 1.04,
        width,
        font,
        ink,
        'left',
        true,
        true,
      ),
    )
    d.text(m.caption, left, y + (lines.length === 2 ? font : font * 0.55) + 39, width, 33, muted)
  })
  const score = m.percent ?? scoreText(m.score)
  d.enter(0.18, 12, () => {
    d.text(
      score + (m.percent || m.score == null ? '' : '/10'),
      right,
      hero + 53,
      275,
      65,
      accent,
      'right',
    )
    d.text(m.source ? m.source + ' · ' + m.label : m.label, left, hero + 53, width - 288, 41)
    d.rect(left, hero + 117, width, 2, 1, '#37394c')
  })
  if (m.stats) {
    const grid = m.grid
    // On short series centre a single block without shrinking the cells.
    const origin = hero + 160
    drawGrid(d, grid, left, origin, width, 1500 - origin, true, m.best)
    if (grid.total > 1)
      d.enter(0.4, 8, () =>
        d.text(
          tr('Extrait') + ' ' + grid.index + '/' + grid.total,
          right,
          1560,
          width * 0.42,
          33,
          muted,
          'right',
        ),
      )
  } else {
    const step = Math.min(120, 530 / Math.max(1, m.sources.length))
    m.sources.forEach((a, i) => {
      const cy = hero + 158 + (i + 0.5) * step
      const h = Math.min(19, step * 0.26)
      d.enter(0.3 + i * 0.06, 16, () => {
        sourceMark(d, a.name, a.label, left, cy, 270, Math.min(43, step * 0.6))
        d.rect(360, cy - h / 2, 392, h, h / 2, '#303346')
        d.rect(
          360,
          cy - h / 2,
          392 * Math.min(1, Math.max(0, a.v / 10)),
          h,
          h / 2,
          band(a.v)?.[3] ?? accent,
        )
        d.text(a.score, right, cy, 155, Math.min(55, step * 0.68), ink, 'right')
      })
    })
  }
  d.enter(0.75, 8, () => {
    d.path(mark, left, 1533, 1.42, accent)
    d.text('Watch Peak', left + 73, 1560, 265, 36, ink, 'left', true, true)
    if (settings.author.trim())
      d.text(
        '@' + settings.author.trim().replace(/^@+/, ''),
        left + 346,
        1560,
        m.grid.total > 1 ? 268 : width - 346,
        29,
        muted,
      )
  })
}

export function paintShare(
  d: Canvas,
  m: ShareModel,
  vertical: boolean,
  settings: Settings,
  host = 'watchpeak.app',
) {
  const v = vertical
  if (v && m.reel) return paintReel(d, m, settings)
  const { stats, global, peak, score, best, grid, source, sources } = m
  const { theme, author, hook } = settings
  const tr = translator(m.locale)
  const [accent, accent2, base, mint] = palettes[theme]
  const W = v ? 1080 : 1200,
    H = v ? 1920 : 630
  const x = v ? 60 : 38,
    right = v ? 994 : 1162,
    w = right - x
  const bannerHeight = v ? (stats ? 586 : 830) : stats ? 220 : 278
  const py = v ? (stats ? 238 : 354) : stats ? 24 : 29
  const pw = v ? (stats ? 214 : 268) : stats ? 118 : 140,
    ph = Math.round(pw * 1.48)
  const poster = d.has('poster'),
    banner = d.has('banner')
  d.rect(0, 0, W, H, 0, floor)
  d.wash(0, 0, W, H, false, [
    [0, base, 1],
    [0.68, floor, 1],
    [1, base, 0.68],
  ])
  if (banner || poster) {
    if (v) d.image(banner ? 'banner' : 'poster', 0, 0, W, bannerHeight, 0)
    else {
      const offset = stats ? 112 : 186,
        span = stats ? 680 : 810
      d.image(banner ? 'banner' : 'poster', offset, 0, span, bannerHeight, 0)
      d.wash(offset, 0, span, bannerHeight, true, [
        [0, base, 1],
        [0.23, base, 0.72],
        [0.53, base, 0.08],
        [0.75, base, 0.05],
        [1, base, 1],
      ])
    }
  } else d.path(mark, W * 0.38, -W * 0.12, W / 50, '#282843')
  d.wash(
    0,
    0,
    W,
    bannerHeight,
    true,
    v
      ? [
          [0, floor, 0.38],
          [0.7, floor, 0.05],
          [1, floor, 0.18],
        ]
      : [
          [0, floor, 0.25],
          [0.32, floor, 0.42],
          [0.48, floor, 0.02],
          [1, floor, 0.32],
        ],
  )
  d.wash(0, 0, W, bannerHeight, false, [
    [0, floor, v ? 0.68 : 0.27],
    [0.34, floor, banner ? 0.08 : 0.57],
    [0.7, floor, v ? 0.79 : 0.59],
    [1, floor, 1],
  ])
  if (poster)
    d.enter(0.06, 22, () => {
      const r = v ? 20 : 11
      d.rect(x - 3, py - 3, pw + 6, ph + 6, r + 3, '#686979')
      d.image('poster', x, py, pw, ph, r)
    })
  const tx = x + (poster ? pw + (v ? 34 : 27) : 0)
  const bx = v ? x : tx,
    by = v ? 106 : 48
  const logoScale = v ? 1.86 : 1.04
  d.enter(0, 12, () => {
    d.path(mark, bx, by - logoScale * 18, logoScale, accent)
    d.text(
      'Watch Peak',
      bx + logoScale * 49,
      by,
      logoScale * 173,
      logoScale * 25,
      ink,
      'left',
      true,
      true,
    )
  })
  const nameWidth = (v ? right : stats ? 661 : 793) - tx
  const titleFont = v ? (stats ? 82 : 92) : stats ? 53 : 64
  const parts = headline(m.title, nameWidth, titleFont)
  const font = Math.min(
    !v && stats && parts.length === 2 ? 42 : titleFont,
    ...parts.map((p) => fitSize(p, nameWidth, titleFont, true)),
  )
  const ty = v ? (stats ? 408 : 572) : stats ? 113 : 137
  d.enter(0.11, 21, () => {
    if (hook.trim()) {
      if (v)
        d.text(hook.trim(), tx, ty - (parts.length === 2 ? font : font * 0.6) - 32, nameWidth, 36, mint)
      else d.text(hook.trim(), tx + 220, by, nameWidth - 220, 20, mint)
    }
    parts.forEach((line, i) =>
      d.text(
        line,
        tx,
        ty + (i - (parts.length - 1) / 2) * font * 1.05,
        nameWidth,
        font,
        ink,
        'left',
        true,
        true,
      ),
    )
    d.text(
      m.caption,
      tx,
      v ? py + ph - 34 : py + ph - 16,
      nameWidth,
      v ? 32 : 21,
      '#e1e3ef',
      'left',
      false,
    )
  })
  function metric(
    cx: number,
    cy: number,
    width: number,
    amount: string,
    title: string,
    color: string,
    size: number,
  ) {
    const denom = !!amount && amount !== '—' && !amount.includes('%')
    d.text(amount, cx - (denom ? size * 0.27 : 0), cy, width, size, color, 'center')
    if (denom)
      d.text('/10', cx + size * 0.76, cy + size * 0.18, width * 0.23, size * 0.3, muted, 'center', false)
    d.text(title, cx, cy + size * 0.77, width, size * 0.374, muted, 'center')
  }
  if (stats) {
    const left = v ? x : 688
    const width = right - left
    const mw = width / 3
    const cy = v ? 633 : 70
    const size = v ? 74 : 47
    d.enter(0.22, 19, () => {
      if (!v) d.rect(left - 9, 24, width + 12, 104, 17, '#171a2a')
      for (const i of [1, 2])
        d.rect(left + i * mw, cy - size * 0.43, v ? 2 : 1, size * 1.34, 0, '#383c51')
      const useMedian = source && global == null
      metric(
        left + mw / 2,
        cy,
        mw - 19,
        scoreText(useMedian ? m.median : global),
        tr(useMedian ? 'Médiane' : source ? 'Note du titre' : 'Score global'),
        accent,
        size,
      )
      metric(
        left + mw * 1.5,
        cy,
        mw - 19,
        scoreText(score),
        tr(v ? 'Moyenne des épisodes' : 'Moy. épisodes'),
        ink,
        size,
      )
      metric(
        left + mw * 2.5,
        cy,
        mw - 19,
        scoreText(peak),
        [tr('Pic'), best].filter(Boolean).join(' · '),
        mint,
        size,
      )
    })
    const dy = v ? 772 : 167
    const gap = v ? 12 : 7
    // Episode providers may have no overall score. Always credit the chosen
    // provider, without repeating the title score or borrowing someone else's.
    const chips = source
      ? [{ name: source, label: tr(source), detail: m.episodeVotes || tr('Source des notes') }]
      : sources.map((a) => ({ name: a.name, label: a.label, detail: a.score }))
    const n = chips.length
    const count = Math.max(1, Math.ceil(n / Math.max(1, Math.ceil(n / 4))))
    const many = n > 4
    const sourceLeft = many && !v ? x : left
    const sw = (right - sourceLeft - gap * (count - 1)) / count
    const chipH = v ? (many ? 44 : 66) : many ? 30 : 43
    const sy = many ? (v ? 752 : 222) : dy
    chips.forEach((a, i) => {
      const offset = i % count
      const sx = sourceLeft + offset * (sw + gap)
      const y = sy + Math.floor(i / count) * (chipH + (v ? 7 : 4))
      const inset = v ? 15 : 9
      const numWidth = source ? sw * 0.46 : v ? 62 : 37
      d.enter(0.35 + i * 0.044, 12, () => {
        d.rect(sx, y - chipH / 2, sw, chipH, v ? 13 : 9, a.name === 'Watch Peak' ? '#3b315a' : '#222537')
        sourceMark(
          d,
          a.name,
          a.label,
          sx + inset,
          y,
          sw - numWidth - inset * 2,
          source ? (v ? 38 : 25) : v ? 29 : 19,
        )
        d.text(
          a.detail,
          sx + sw - inset,
          y,
          numWidth,
          source ? (v ? 28 : 18) : v ? 34 : 22,
          source ? muted : ink,
          'right',
        )
      })
    })
    const y = v ? (n > 8 ? 905 : 865) : many ? 218 + Math.ceil(n / 4) * 34 : 235
    d.enter(0.42, 14, () => {
      d.text(tr('Notes par épisode'), x, y, v ? w * 0.59 : 347, v ? 39 : 28)
      d.text(
        m.count,
        v ? right : x + 364,
        y,
        v ? w * 0.38 : 265,
        v ? 28 : 20,
        muted,
        v ? 'right' : 'left',
        false,
      )
      if (!v) legend(d, 707, y - 13, right - 707, false)
    })
    drawGrid(d, grid, x, y + (v ? 54 : 31), w, (v ? 1595 : 554) - y - (v ? 54 : 31), v, best)
    if (v) d.enter(0.95, 15, () => legend(d, x, 1640, w, true))
  } else {
    const cx = v ? W / 2 : 993,
      cy = v ? 917 : 109
    d.enter(0.27, 14, () => {
      if (!v) d.rect(838, 38, 317, 178, 22, '#171a2a')
      metric(cx, cy, v ? w : 290, m.percent ?? scoreText(score), m.label, accent, v ? 148 : 86)
    })
    if (source && sources[0]) {
      singleRating(d, sources[0], x, w, v, m.percent ? accent2 : (band(score)?.[3] ?? accent))
    } else {
      const y = v ? 1153 : 285
      d.enter(0.42, 14, () => {
        d.text(tr('Les notes par plateforme'), x, y, w * 0.74, v ? 44 : 29)
        d.text(m.count, right, y, w * 0.24, v ? 30 : 23, muted, 'right', false)
      })
      const rowArea = (v ? 1650 : 557) - y - (v ? 48 : 32)
      const n = sources.length
      const step = Math.min(v ? 123 : 66, rowArea / Math.max(n, 1))
      if (!n) d.text(tr('En attente des premières notes'), x, y + rowArea / 2, w, v ? 39 : 25, muted)
      sources.forEach((a, i) => {
        const cy = y + (v ? 48 : 32) + (i + 0.5) * step + (rowArea - n * step) * 0.35
        const fs = Math.min(v ? 42 : 27, step * 0.56)
        const bh = Math.min(v ? 22 : 14, step * 0.27)
        const bar = x + w * (v ? 0.32 : 0.34)
        const length = w * (v ? 0.49 : 0.55)
        d.enter(0.54 + (0.65 * i) / n, 26, () => {
          if (a.name === 'Watch Peak')
            d.rect(x - 9, cy - step * 0.47, w + 18, step * 0.94, 10, '#352e50')
          const sub = !!a.votes && v && step > 70
          sourceMark(d, a.name, a.label, x, cy - (sub ? 12 : 0), w * (v ? 0.29 : 0.18), fs)
          if (a.votes && (sub || !v))
            d.text(
              a.votes,
              sub ? x : bar - 32,
              cy + (sub ? 31 : 0),
              sub ? w * 0.29 : w * 0.13,
              sub ? 25 : Math.min(19, fs * 0.8),
              muted,
              sub ? 'left' : 'right',
              false,
            )
          d.rect(bar, cy - bh / 2, length, bh, bh / 2, '#303346')
          d.rect(
            bar,
            cy - bh / 2,
            length * Math.min(1, Math.max(0, a.v / 10)),
            bh,
            bh / 2,
            a.positive ? accent2 : (band(a.v)?.[3] ?? accent),
          )
          d.text(a.score, right, cy, w * (v ? 0.16 : 0.095), fs * 1.23, ink, 'right')
        })
      })
    }
  }
  d.enter(1.02, 10, () => {
    const y = v ? 1778 : 600
    d.rect(x, y - (v ? 55 : 27), w, 1, 0, '#383c51')
    d.text(host.replace(/^www\./, ''), x, y, w * 0.27, v ? 35 : 22, accent)
    if (author.trim())
      d.text('@' + author.trim().replace(/^@+/, ''), right, y, w * 0.62, v ? 33 : 20, ink, 'right')
  })
}
