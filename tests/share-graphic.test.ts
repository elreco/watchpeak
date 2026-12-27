import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { shareArt, artworkUrl } from '../server/shareArt.ts'
import { renderCard, shareSVG } from '../server/share.ts'
import { gridPage, shareModel, shareSelection, pageNumber } from '../shared/shareData.ts'
import { paintShare, type Canvas } from '../shared/shareGraphic.ts'
import { ratingTone } from '../shared/ratingTile.ts'
import { home, scoreText, type Title } from '../shared/model.ts'
import { locales, translator } from '../shared/locale.ts'
import { allSources, bands, code } from '../shared/analytics.ts'

const episode = (s: number, e: number) => ({ s, e, name: 'Sample', scores: { IMDb: 8.1, TVmaze: 8.3 } })
const title: Title = {
  id: home,
  kind: 'series',
  name: 'A & B',
  year: '2008',
  genres: [],
  ratings: [{ source: 'IMDb', value: 9.1, via: 'IMDb', url: '', raw: '9.1/10' }],
  episodes: [7, 13, 13, 13, 16].flatMap((len, i) =>
    Array.from({ length: len }, (_, j) => episode(i + 1, j + 1)),
  ),
  fetchedAt: new Date().toISOString(),
  imdbDaily: { personal: false, publishedAt: Date.now(), runDate: '2026-03-04' },
}

test('Portrait et paysage · les 62 notes restent imprimées avec les deux orientations', () => {
  for (const portrait of [true, false]) {
    for (const axes of ['episodes', 'seasons']) {
      const params = new URLSearchParams({ format: portrait ? 'portrait' : 'landscape', axes })
      const svg = shareSVG(title, params)
      const scene = shareModel(title, params.toString(), 'fr', portrait)
      assert.equal(scene.grid.total, 1)
      assert.equal((svg.match(/>8\.2<\/text>/g) ?? []).length, 64)
      assert.ok(svg.includes('>9.1</text>'))
      assert.ok(svg.includes('>E16</text>') && svg.includes('>S5</text>'))
      assert.match(svg, /font-family="Peak Wide"[^>]*>A &amp; B</)
      assert.match(svg, /font-family="Peak Display"[^>]*>8\.2</)
      assert.match(svg, /font-family="Figtree"/)
      assert.equal(scene.best, 'S1 E1')
      assert.doesNotMatch(svg, /Mise à jour quotidienne|2026-03-04|UTC/)
      assert.ok(!/NaN|undefined|Infinity/.test(svg))
    }
  }
})
test('La carte imprime les mêmes chiffres et les mêmes couleurs que les notes affichées, y compris sans note', () => {
  const values = [5.9, 6.1, 7.2, 7.9, 7.95, 8.5, 9.1, 10, null]
  const sample = {
    ...title,
    episodes: values.map((value, i) => ({
      ...episode(1, i + 1),
      scores: value == null ? ({} as Record<string, number>) : { TVmaze: value },
    })),
  }
  for (const format of ['portrait', 'landscape']) {
    const svg = shareSVG(sample, new URLSearchParams({ format }))
    for (const value of values) {
      const { fill, ink } = ratingTone(value)
      assert.ok(
        svg.includes('fill="' + fill + '"/><text ') &&
          svg.includes('fill="' + ink + '">' + scoreText(value) + '</text>'),
        String(value),
      )
    }
  }
})
test('Les exports gardent des cases carrées de même taille, y compris les trous et les épisodes sans note', () => {
  const fills = new Set<string>([...bands.map((b) => b[3]), '#171a29', '#282d38'])
  const sample = {
    ...title,
    episodes: [...title.episodes, { ...episode(5, 17), scores: {} }, episode(5, 48)],
  }
  for (const portrait of [true, false]) {
    for (const query of ['', '?axes=seasons', '?season=1', '?season=5&source=IMDb']) {
      const { total } = shareModel(sample, query, 'fr', portrait).grid
      for (let page = 1; page <= total; page++) {
        const scene = shareModel(sample, query, 'fr', portrait, page)
        const sides: number[] = []
        const canvas: Canvas = {
          has: () => false,
          image() {},
          wash() {},
          path() {},
          text() {},
          enter: (_t, _dy, draw) => draw(),
          rect(x, y, w, h, _r, fill) {
            if (!fills.has(fill) || h <= 10) return // Legend swatches
            assert.equal(w, h)
            assert.ok(x >= 0 && x + w <= (portrait ? 1080 : 1200))
            assert.ok(y >= 0 && y + h <= (portrait ? 1920 : 630))
            sides.push(w)
          },
        }
        paintShare(canvas, scene, portrait, { theme: 'violet', author: '', hook: '', duration: 7 })
        assert.equal(new Set(sides).size, 1)
        assert.equal(
          sides.length,
          scene.grid.panels.reduce((n, p) => n + p.columns.length * p.lines.length, 0),
        )
      }
    }
  }
})

test('Les épisodes sont accessibles exactement une fois sur les différentes pages sans changer la moyenne', () => {
  for (const [ns, ne] of [
    [1, 25],
    [10, 25],
    [5, 16],
    [36, 21],
    [14, 14],
    [1, 1150],
    [15, 1],
    [9, 9],
  ]) {
    const rows = Array.from({ length: ns }, (_, i) =>
      Array.from({ length: ne }, (_, j) => ({ s: i + 1, e: j + 1, v: j % 2 ? 7.3 : null })),
    )
    for (const portrait of [true, false])
      for (const transposed of [true, false]) {
        const first = gridPage(rows, portrait, transposed, 1)
        const all = []
        for (let p = 1; p <= first.total; p++) {
          const { panels, index } = gridPage(rows, portrait, transposed, p)
          assert.equal(index, p)
          for (const panel of panels)
            for (const row of panel.lines)
              for (const [i, cell] of row.cells.entries()) {
                assert.ok(cell)
                assert.equal(row.label, transposed ? 'E' + cell.e : 'S' + cell.s)
                assert.equal(panel.columns[i], transposed ? 'S' + cell.s : 'E' + cell.e)
                all.push(code(cell))
              }
        }
        assert.deepEqual(all.sort(), rows.flat().map(code).sort())
        assert.equal(gridPage(rows, portrait, transposed, 9999).index, first.total)
      }
  }
  for (const value of [null, '', '0', 'x', '-1', '1.2', '80000']) assert.equal(pageNumber(value), 1)
})
test('Périmètre, épisodes non notés et saison incomplète gardent des significations distinctes', () => {
  const sample = {
    ...title,
    episodes: [
      episode(1, 1),
      episode(2, 1),
      { ...episode(2, 3), scores: {} as Record<string, number> },
      episode(3, 2),
    ],
  }
  const t = shareModel(sample, '?season=2&source=IMDb', 'fr')
  assert.equal(t.score, 8.1)
  assert.equal(t.global, 9.1)
  assert.equal(t.best, 'S2 E1')
  assert.equal(t.grid.panels[0].lines[0].cells[1]?.v, null)
  assert.deepEqual(t.grid.panels[0].columns, ['E1', 'E3'])
  const table = shareModel(sample, '', 'fr')
  assert.equal(table.grid.panels[0].lines[1].cells[1], null)
  assert.ok(shareSVG(sample, new URLSearchParams('season=2&source=IMDb')).includes('>—</text>'))
  assert.ok(!('attribution' in shareModel(sample, '?source=TVmaze', 'fr')))
})
test('La source du partage reste locale, respecte la saison et accompagne le lien et les exports', () => {
  const series: Title = {
    ...title,
    ratings: [...title.ratings, { source: 'Trakt', value: 9.8, via: 'Trakt', raw: '9.8', url: '' }],
    episodes: [
      { ...episode(1, 1), scores: { TVmaze: 8 } },
      { ...episode(2, 1), scores: { IMDb: 9, 'Watch Peak': 7 } },
      { ...episode(2, 2), scores: { IMDb: 8 } },
      { ...episode(2, 3), scores: {} },
    ],
  }
  const original = '?season=2&source=IMDb&axes=seasons&view=curve&token_hash=secret'
  const initial = shareSelection(series, original)
  assert.equal(initial.selected, 'IMDb')
  assert.deepEqual(initial.options, [allSources, 'Watch Peak', 'IMDb'])
  assert.equal(initial.hints.get(allSources), '2 / 3')
  assert.equal(initial.hints.get('Watch Peak'), '1 / 3')
  const shared = shareSelection(series, original, 'Watch Peak')
  assert.equal(shared.query, '?season=2&source=Watch+Peak&axes=seasons&view=curve')
  assert.equal(shareSelection(series, original).selected, 'IMDb')
  for (const vertical of [true, false]) {
    const model = shareModel(series, shared.query, 'fr', vertical)
    assert.equal(model.global, null)
    assert.equal(model.score, 7)
    assert.equal(model.available, true)
    assert.ok(!('attribution' in model))
    assert.deepEqual(
      model.rows.flat().map((cell) => cell.v),
      [7, null, null],
    )
    assert.deepEqual(model.grid.panels[0].columns, ['S2'])
    const params = new URLSearchParams(shared.query)
    if (vertical) params.set('format', 'portrait')
    assert.match(shareSVG(series, params), /Median/)
    params.set('lang', 'fr')
    const svg = shareSVG(series, params)
    assert.match(svg, /Médiane/)
    assert.doesNotMatch(svg, /IMDb|Trakt|TVmaze|secret|9\.1<\/text>/)
  }
  const all = shareSelection(series, original, allSources)
  assert.equal(all.query, '?season=2&axes=seasons&view=curve')
  assert.equal(shareModel(series, all.query, 'fr').score, 8)
  for (const name of ['Trakt', 'TVmaze', 'missing', 'constructor']) {
    const missing = shareSelection(series, original, name)
    assert.equal(missing.fallback, true)
    assert.equal(missing.query, all.query)
  }
})

test('Le partage d’un titre sans grille respecte la source, les pourcentages et retire les anciens avis de presse', () => {
  const film: Title = {
    ...title,
    kind: 'movie',
    id: 'movie-tt0816692',
    episodes: [],
    ratings: [
      ...title.ratings,
      { source: 'AlloCiné presse', value: 8.6, via: 'AlloCiné', raw: '4.3/5', url: '' },
      {
        source: 'Rotten Tomatoes',
        value: 9.3,
        positive: true,
        via: 'Rotten Tomatoes',
        raw: '93 %',
        url: '',
      },
    ],
  }
  const press = shareSelection(film, '?axes=seasons&season=3', 'AlloCiné presse')
  assert.equal(press.query, '')
  assert.equal(press.hints.has('AlloCiné presse'), false)
  assert.equal(shareModel(film, press.query, 'fr').score, 9.1)
  assert.equal(shareModel(film, '', 'fr').score, 9.1)
  const rt = shareSelection(film, press.query, 'Rotten Tomatoes')
  assert.equal(rt.hints.get(rt.selected), '93 %')
  const scene = shareModel(film, rt.query, 'en')
  assert.equal(scene.stats, false)
  assert.equal(scene.available, true)
  assert.equal(scene.score, null)
  assert.equal(scene.percent, '93 %')
  assert.deepEqual(
    scene.sources.map((r) => r.name),
    ['Rotten Tomatoes'],
  )
  const svg = shareSVG(film, new URLSearchParams(rt.query))
  assert.match(svg, /93 %/)
  assert.doesNotMatch(svg, /IMDb|AlloCiné|9\.3<\/text>|>\/10</)
  const empty = shareSelection({ ...film, ratings: [] }, '', 'Watch Peak')
  assert.deepEqual(empty.options, [allSources, 'Watch Peak'])
  assert.equal(empty.selected, 'Watch Peak')
  assert.equal(empty.hints.get('Watch Peak'), '—')
  assert.equal(shareModel(film, empty.query, 'fr').available, false)
})
test('Illustrations de partage · seulement les hôtes du catalogue et les images raster bornées', async (t) => {
  for (const path of [
    'http://static.tvmaze.com/test.jpg',
    'https://static.tvmaze.com.example.org/test.jpg',
    'https://example.org/a.png',
    'https://static.tvmaze.com/a.svg',
    'https://user@image.tmdb.org/a.jpg',
    'https://image.tmdb.org:99/a.jpg',
    'file:///etc/hosts',
    'data:image/png;base64,abc',
  ]) {
    assert.equal(artworkUrl(path), undefined)
  }
  const sample = await sharp({ create: { width: 88, height: 119, channels: 3, background: '#ca0000' } })
    .jpeg()
    .toBuffer()
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    calls++
    assert.equal(options.redirect, 'error')
    if (url.pathname.includes('oversize'))
      return new Response('body', {
        headers: { 'Content-Type': 'image/png', 'Content-Length': '9999999' },
      })
    if (url.pathname.includes('empty')) return new Response('error', { status: 404 })
    return new Response(new Uint8Array(sample), { headers: { 'Content-Type': 'image/jpeg' } })
  })
  const t1 = {
    ...title,
    poster: 'https://static.tvmaze.com/scenario.jpg',
    background: 'https://image.tmdb.org/another.jpg',
  }
  const [art, second] = await Promise.all([shareArt(t1), shareArt(t1)])
  assert.deepEqual(art, second)
  assert.equal(calls, 2)
  assert.ok(art.poster?.startsWith('data:image/jpeg;base64,'))
  assert.ok(art.banner?.startsWith('data:image/jpeg;base64,'))
  const svg = shareSVG(t1, new URLSearchParams(), art)
  assert.equal((svg.match(/href="data:image\/jpeg/g) ?? []).length, 2)
  assert.doesNotMatch(svg, /static\.tvmaze|image\.tmdb/)
  const miss = await shareArt({
    ...title,
    poster: 'https://static.tvmaze.com/empty.jpg',
    background: 'https://image.tmdb.org/oversize.jpg',
  })
  assert.equal(miss.poster, undefined)
  assert.equal(miss.banner, undefined)
  const png = renderCard(t1, new URLSearchParams('format=portrait'), art)
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920])
  const [r, g] = await sharp(png).extract({ left: 110, top: 425, width: 1, height: 1 }).raw().toBuffer()
  assert.ok(r > 160 && g < 30)
})
test('Le pourcentage Steam ne devient pas une note et la personnalisation reste hors de la carte publique', () => {
  const item: Title = {
    ...title,
    kind: 'game',
    id: 'game-3',
    episodes: [],
    ratings: [{ source: 'Steam', value: 9.5, positive: true, via: 'Steam', url: '', raw: '95 %' }],
  }
  const svg = shareSVG(item, new URLSearchParams('author=secret&hook=secret'))
  assert.match(svg, /95 %/)
  assert.doesNotMatch(svg, />9\.5<|>\/10<|secret|IMDb · /)
  for (const vertical of [true, false]) {
    const text: string[] = []
    const canvas: Canvas = {
      has: () => false,
      image() {},
      wash() {},
      rect() {},
      path() {},
      enter: (_t, _dy, fn) => fn(),
      text(value) {
        text.push(value)
      },
    }
    paintShare(canvas, shareModel(item, '', 'fr', vertical), vertical, {
      theme: 'rose',
      author: 'alex',
      hook: 'À ton tour !',
      duration: 7,
    })
    assert.ok(text.includes('@alex') && text.includes('À ton tour !'))
  }
  for (const language of locales)
    for (const label of [
      'Vidéo',
      'Portrait',
      'Paysage',
      'Note du titre',
      'Moy. épisodes',
      'Extrait suivant',
      'Extrait précédent',
    ]) {
      assert.ok(translator(language)(label))
    }
})
