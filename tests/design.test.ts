import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mean, scoreText } from '../shared/model.ts'
import { ratingTone, tileDimensions } from '../shared/ratingTile.ts'
import { bands, scale } from '../src/ui/scale.ts'

const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8')
function color(token: string) {
  const key = token.replace(/^var\((.*)\)$/, '$1')
  const hex = css.match(new RegExp(key + ':\\s*#([0-9a-f]{6});', 'i'))?.[1]
  assert.ok(hex, key)
  return '#' + hex
}
function luminance(token: string) {
  const [r, g, b] = color(token)
    .slice(1)
    .match(/../g)!
    .map((x) => {
      const c = parseInt(x, 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((u, v) => u - v)
  const ratio = (y + 0.05) / (x + 0.05)
  assert.ok(ratio >= 4.5, a + ' / ' + b + ' = ' + ratio.toFixed(2))
}
test('Échelle des épisodes · seuils arrondis et notes manquantes', () => {
  for (const [min, n] of bands) assert.equal(scale(min).fill, 'var(--scale-' + n + ')')
  assert.equal(scoreText(mean([8.2, 7.7])), '8.0')
  assert.equal(scale(mean([8.2, 7.7])).fill, scale(8).fill)
  assert.equal(scale(8.96).fill, scale(9).fill)
  assert.equal(scale(8.91).fill, scale(8.5).fill)
  assert.equal(scale(10).fill, scale(9.5).fill)
  assert.notEqual(scale(null).fill, scale(0).fill)
})
test('Contraste des cases, des libellés, des champs et des boutons', () => {
  for (const value of [null, ...bands.map(([min]) => min)]) {
    const { fill, ink, label } = scale(value)
    contrast(fill, ink)
    contrast(label, '--surface')
  }
  for (const token of ['--primary', '--primary-hover', '--primary-press'])
    contrast(token, '--on-primary')
  for (const token of ['--text', '--muted', '--quiet', '--error', '--primary']) {
    for (const base of ['--canvas', '--surface', '--raised']) contrast(token, base)
  }
})
test('Logo · formes identiques et animation conditionnée aux préférences', () => {
  const files = ['mark', 'animated', 'favicon'].map((name) =>
    readFileSync(new URL('../public/brand/' + name + '.svg', import.meta.url), 'utf8'),
  )
  const paths = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1])
  const brand = readFileSync(new URL('../src/ui/components.tsx', import.meta.url), 'utf8')
  assert.deepEqual(paths(brand), paths(files[0]))
  assert.equal(paths(files[0]).length, 2)
  for (const svg of files.slice(1)) assert.deepEqual(paths(svg), paths(files[0]))
  assert.match(files[1], /prefers-reduced-motion:\s*no-preference/)
})
test('Affiches, grilles et partages utilisent les mêmes fonds et contrastes aux seuils d’arrondi', () => {
  for (const value of [
    null,
    10,
    ...bands.flatMap(([n]) => [n, Math.max(0, n - 0.05), Math.max(0, n - 0.06)]),
  ]) {
    const web = scale(value)
    const graphic = ratingTone(value)
    assert.equal(color(web.fill), graphic.fill)
    assert.equal(color(web.ink), graphic.ink)
  }
})
test('Les chiffres et les coins suivent les proportions du carré dans l’interface et les exports', () => {
  const ui = readFileSync(new URL('../src/ui/ui.css', import.meta.url), 'utf8')
  const { radius, valueSize } = tileDimensions(100)
  const tile = ui.match(/\.ratingTile(?:,\s*\.ratingTile\.skeleton)?\s*\{([^}]+)\}/)?.[1]
  assert.ok(tile?.includes('aspect-ratio: 1;'))
  assert.ok(tile?.includes('border-radius: ' + radius + '%;'))
  assert.ok(
    ui
      .match(/\.ratingTile > \.ratingValue\s*\{([^}]+)\}/)?.[1]
      .includes('font-size: ' + valueSize + 'cqi;'),
  )
})

test('La police des titres et des notes est préchargée depuis le même fichier local', () => {
  const ui = readFileSync(new URL('../src/ui/ui.css', import.meta.url), 'utf8')
  const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const font = readFileSync(new URL('../src/ui/peak-display.woff2', import.meta.url))
  assert.equal(font.toString('ascii', 0, 4), 'wOF2')
  assert.match(template, /rel="preload" href="\/src\/ui\/peak-display\.woff2" as="font"[^>]*crossorigin/)
  assert.match(ui, /src: url\(['"]\.\/peak-display\.woff2['"]\)/)
  assert.ok(css.includes("--font-display: 'Peak Display'"))
})
