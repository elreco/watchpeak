// Run from the repository root with Node 24 and FFmpeg on PATH.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
const site = 'https://www.scottbuckley.com.au',
  library = site + '/library/'
const out = 'public/music/',
  index = 'shared/reelCatalog.json'
await mkdir(out, { recursive: true })
const saved = JSON.parse(await readFile(index, 'utf8').catch(() => '{}'))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replaceAll('&amp;', '&')
async function load(url, headers = {}) {
  if (new URL(url).origin !== site) throw Error('Unapproved source')
  for (let n = 0; n < 3; n++) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(45000), redirect: 'error' }).catch(
      () => null,
    )
    if (r?.ok) return r
    if (r?.status === 404) break
    await wait(2000 * (n + 1))
  }
  throw Error('Download failed ' + url)
}
function audio(input, args) {
  const r = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-loglevel', 'error', '-threads', '1', '-i', 'pipe:0', '-vn', ...args, 'pipe:1'],
    { input, maxBuffer: 16000000, timeout: 30000, windowsHide: true },
  )
  if (r.status !== 0) throw Error('FFmpeg ' + r.stderr.toString().slice(-120))
  return r.stdout
}
const mono = (b) => audio(b, ['-ac', '1', '-ar', '8000', '-f', 's16le'])
function energy(pcm) {
  const stats = []
  for (let i = 0; i + 4000 <= pcm.length; i += 4000) {
    let sum = 0
    for (let j = i; j < i + 4000; j += 2) sum += pcm.readInt16LE(j) ** 2
    stats.push(Math.sqrt(sum / 2000))
  }
  return stats
}
async function clip(slug, url, name) {
  const path = out + slug + '.mp3'
  const bytes = await readFile(path).catch(() => null)
  if (bytes && saved[slug]?.sha256 === digest(bytes)) return saved[slug]
  // Download only the final passage. Select 16 consecutive seconds with strong, consistent audio.
  const r = await load(url, { Range: slug === 'rise-above' ? 'bytes=950000-2600000' : 'bytes=-1650000' })
  if (Number(r.headers.get('content-length')) > 20000000) throw Error('File too large')
  const data = Buffer.from(await r.arrayBuffer())
  const levels = energy(mono(data))
  let best = -Infinity,
    at = -1,
    volume = 1
  for (let i = 1; i + 64 <= levels.length; i++) {
    const section = levels.slice(i, i + 64)
    const mean = Math.sqrt(section.reduce((s, n) => s + n * n, 0) / 64)
    const score = mean + Math.min(...section) * 1.5
    if (score > best) {
      best = score
      at = i / 4
      volume = mean
    }
  }
  if (at < 0) throw Error('Track too short')
  const mp3 = audio(data, [
    '-ss',
    String(at),
    '-t',
    '15.65',
    '-af',
    'volume=' + Math.min(16, 4100 / volume) + ',alimiter=limit=0.93:level=false:latency=true',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-map_metadata',
    '-1',
    '-metadata',
    'artist=Scott Buckley',
    '-metadata',
    'title=' + name + ' (excerpt)',
    '-metadata',
    'copyright=CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
    '-metadata',
    'comment=' + library + slug + '/',
    '-b:a',
    '160k',
    '-f',
    'mp3',
  ])
  const check = energy(mono(mp3))
  if (check.length < 61 || check.slice(1, 60).some((n) => n < 110)) throw Error('Quiet passage')
  await writeFile(path, mp3)
  return {
    sha256: digest(mp3),
    offset: slug === 'rise-above' ? Math.round(at + 950000 / 40000) : -(levels.length / 4 - at),
  }
}
const posts = []
for (let p = 1; p <= 50; p++) {
  const r = await load(
    library +
      'wp-json/wp/v2/posts?per_page=100&page=' +
      p +
      '&_fields=slug,title,content,link,class_list',
  )
  posts.push(...(await r.json()))
  if (p >= Number(r.headers.get('x-wp-totalpages'))) break
}
const failures = []
const found = {}
let next = 0
async function worker() {
  while (next < posts.length) {
    const { slug, title, content, link, class_list } = posts[next++]
    try {
      const html = content.rendered
      const src = html.match(/href=["']([^"']+?\.mp3)["']/i)?.[1]?.replace(/^http:/, 'https:')
      if (
        !src ||
        !/^[a-z0-9-]+$/.test(slug) ||
        link.replace(/^http:/, 'https:') !== library + slug + '/' ||
        !html.includes('creativecommons.org/licenses/by/4.0/') ||
        (!/<pre>[^<]+by Scott Buckley/i.test(html) && slug !== 'latin-dish-pigs')
      )
        throw Error('Check source and licence')
      const name = decode(title.rendered).replace(/<[^>]*>/g, '')
      const rec = await clip(slug, src, name)
      const tags = class_list
        .filter((s) => /^(mood|genre)-/.test(s))
        .map((s) => s.replace(/^(mood|genre)-/, '').replace(/-2$/, ''))
      found[slug] = {
        name: name + ' · Scott Buckley',
        sha256: rec.sha256,
        offset: rec.offset,
        tags: [...new Set(tags)],
      }
      console.log('OK', slug)
    } catch (e) {
      failures.push(slug)
      console.error(slug, e.message)
    }
  }
}
await Promise.all([worker(), worker(), worker()])
const all = Object.fromEntries(
  Object.entries({ ...saved, ...found }).sort(([a], [b]) => a.localeCompare(b, 'en')),
)
await writeFile(index, JSON.stringify(all, null, 2) + '\n')
await writeFile(
  out + 'CREDITS.md',
  '# Music in Watch Peak\n\nExcerpts by [Scott Buckley](' +
    site +
    '/), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each excerpt is trimmed, volume-adjusted and re-encoded. The Studio adds fades. Include the supplied credit with each post. The composer does not endorse Watch Peak.\n\n| Original recording | Approximate start (s, negative from end) |\n| --- | ---: |\n' +
    Object.entries(all)
      .map(([id, t]) => '| [' + t.name.split(' · ')[0] + '](' + library + id + '/) | ' + t.offset + ' |')
      .join('\n') +
    '\n',
)
console.log(Object.keys(all).length, 'tracks. Failed:', failures)
if (failures.length) process.exitCode = 1
