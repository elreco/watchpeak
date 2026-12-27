import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const base = readFileSync('public/brand/favicon.svg', 'utf8')
  .replace(/<style>[^]*?<\/style>/, '')
  .replace('<rect ', '<rect fill="#5437bd" ')
const png = (size, touch = false) =>
  new Resvg(
    touch ? base.replace(/<rect [^>]+>/, '<rect width="48" height="48" fill="#5437bd"/>') : base,
    { fitTo: { mode: 'width', value: size } },
  )
    .render()
    .asPng()
const sizes = [16, 32, 48, 64]
const header = Buffer.alloc(6 + 16 * sizes.length)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
const icons = sizes.map((size, i) => {
  const data = png(size)
  const row = 6 + 16 * i
  header[row] = header[row + 1] = size
  header.writeUInt16LE(1, row + 4)
  header.writeUInt16LE(32, row + 6)
  header.writeUInt32LE(data.length, row + 8)
  header.writeUInt32LE(offset, row + 12)
  offset += data.length
  return data
})
writeFileSync('public/favicon.ico', Buffer.concat([header, ...icons]))
writeFileSync('public/brand/icon-32.png', png(32))
writeFileSync('public/apple-touch-icon.png', png(180, true))
for (const size of [192, 512]) writeFileSync('public/brand/app-' + size + '.png', png(size))

// Keep the entire mark inside the central 80% diameter under every Android mask.
const adaptive = base
  .replace(/<rect [^>]+>/, '<rect width="48" height="48" fill="#5437bd"/>')
  .replace('translate(3 6)', 'translate(7.2 9.6) scale(.8)')
writeFileSync(
  'public/brand/maskable-512.png',
  new Resvg(adaptive, { fitTo: { mode: 'width', value: 512 } }).render().asPng(),
)
