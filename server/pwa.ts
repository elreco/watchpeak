import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import qrCode from 'qrcode-generator'
import { languages, localURL, translator, type Locale } from '../shared/locale.ts'

export function manifest(locale: Locale) {
  const tr = translator(locale)
  return {
    id: '/',
    name: 'Watch Peak',
    short_name: 'Watch Peak',
    lang: languages[locale].tag,
    description: tr('Notes, épisodes et classements de séries, films, jeux vidéo et animés.'),
    // Resolve the current preference at launch, even if it changed after installation.
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0d0e15',
    theme_color: '#0d0e15',
    categories: ['entertainment', 'lifestyle'],
    icons: [
      { src: '/brand/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      ['Ma liste', '/watchlist'],
      ['Comparer', '/compare'],
      ['Studio de partage', '/studio'],
      ['Hors ligne', '/offline'],
    ].map(([label, path]) => ({ name: tr(label), url: path })),
  }
}

export function installQR(origin: string, locale: Locale) {
  const code = qrCode(0, 'M')
  code.addData(new URL(localURL('/install', locale), origin).href)
  code.make()
  return code.createSvgTag({ cellSize: 4, margin: 16, scalable: true })
}

// Only the static reader and its build-time dependencies are available offline.
// Version the worker with these files, so an update installs a complete new reader.
export async function buildWorker(html: string) {
  const worker = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8')
  const sources = ['tvmaze', 'rawg', 'allocine']
    .map((name) => '/sources/' + name + '.png')
    .filter((path) => existsSync('dist' + path))
  const files = new Set([
    '/brand/mark.svg',
    ...sources,
    ...Array.from(html.matchAll(/(?:src|href)="(\/(?:assets|brand)\/[\w./-]+)"/g), (match) => match[1]),
  ])
  const hash = createHash('sha256').update(worker).update(html)
  for (const path of files) hash.update(path).update(await readFile('dist' + path))
  const version = hash.digest('hex').slice(0, 20)
  return 'const version = "' + version + '", files = ' + JSON.stringify([...files]) + '\n' + worker
}
