// Run from the production operator's checkout. Never archive a directory, .env or provider keys.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'

const files = [
  'fly.toml',
  'server/editorial.local.json',
  'server/selection.local.json',
  'public/sources/tvmaze.png',
  'public/sources/rawg.png',
  'public/breaking-bad.jpg',
  ...readdirSync('public')
    .filter((name) => /^[a-f0-9]{32}\.txt$/.test(name))
    .map((name) => 'public/' + name),
]
const archive = execFileSync('tar', ['-czf', '-', ...files])
const digest = createHash('sha256').update(archive).digest('hex')
const parts = archive.toString('base64').match(/.{1,46080}/g)
if (!parts || parts.length > 10) throw Error('Instance exceeds the configured secret slots')
if (process.argv[2] !== '--upload') {
  console.log('Dry run. Archive ready in memory,', parts.length, 'parts,', files.length, 'files.')
} else {
  function put(name, value) {
    execFileSync('gh', ['secret', 'set', name, '--repo', 'elreco/watchpeak', '--env', 'production'], {
      input: value,
      stdio: ['pipe', 'ignore', 'inherit'],
    })
  }
  for (let i = 0; i < 10; i++) put('INSTANCE_0' + i, parts[i] ?? 'EMPTY')
  // Publish the checksum last. Deployments fail closed during a partial rotation.
  put('INSTANCE_SHA256', digest)
}
