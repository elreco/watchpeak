import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, randomBytes } from 'node:crypto'
import { recordings, tracks, type Track } from '../shared/reelMusic.ts'
import { renderCard } from './share.ts'
import type { Art } from '../shared/shareGraphic.ts'
import type { reelContent } from '../shared/reels.ts'

type Content = ReturnType<typeof reelContent>
const ffmpeg = () => process.env.FFMPEG_PATH || 'ffmpeg'
async function musicPath(track: Track) {
  if (!tracks.includes(track)) throw Error('audio')
  const root = existsSync(new URL('../public/music/', import.meta.url)) ? 'public' : 'dist'
  const file = fileURLToPath(new URL('../' + root + '/music/' + track + '.mp3', import.meta.url))
  const bytes = await readFile(file).catch(() => {
    throw Error('audio')
  })
  if (createHash('sha256').update(bytes).digest('hex') !== recordings[track].sha256) throw Error('audio')
  return file
}

// Check the finished MP4, before making its temporary URL available to Instagram.
export async function verifyReelAudio(path: string, duration: number) {
  const { stdout } = await promisify(execFile)(
    ffmpeg(),
    [
      '-v',
      'error',
      '-xerror',
      '-i',
      path,
      '-map',
      '0:a:0',
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { timeout: 10000, maxBuffer: 300000, encoding: 'buffer', windowsHide: true },
  ).catch(() => {
    throw Error('audio')
  })
  if (Math.abs(stdout.length - duration * 16000) > 1600) throw Error('audio')
  for (let second = 0; second < duration; second++) {
    let energy = 0
    const end = Math.min(stdout.length, (second + 1) * 16000)
    for (let i = second * 16000; i < end; i += 2) energy += stdout.readInt16LE(i) ** 2
    if (energy < 8000 * 100 ** 2) throw Error('audio')
  }
}
// Only the running job can create a URL. Never take a path or a URL from a user.
const videos = new Map<string, string>()
export const activeVideo = (id: string) => videos.get(id)
export async function withVideo<T>(reel: Content, art: Art, consume: (id: string) => Promise<T>) {
  if (!reel.valid || ![5, 7, 10, 15].includes(reel.settings.duration)) throw Error('invalid')
  const dir = await mkdtemp(join(tmpdir(), 'wp-reel-'))
  const id = randomBytes(32).toString('hex') + '.mp4'
  const path = join(dir, id)
  const { duration, track } = reel.settings
  try {
    const audio = track
      ? [
          '-i',
          await musicPath(track),
          '-af',
          'atrim=duration=' +
            duration +
            ',afade=t=in:d=0.025,afade=t=out:st=' +
            (duration - 0.35) +
            ':d=0.35',
        ]
      : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']
    // Encode just the entrance, then hold the last frame in the encoder. No
    // browser, no stored MP4 on Supabase and never an array of decoded frames.
    const child = spawn(
      ffmpeg(),
      [
        '-v',
        'error',
        '-threads',
        '1',
        '-filter_threads',
        '1',
        '-f',
        'image2pipe',
        '-framerate',
        '15',
        '-vcodec',
        'png',
        '-i',
        'pipe:0',
        ...audio,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-t',
        String(duration),
        '-vf',
        'fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=' + duration,
        '-c:v',
        'libx264',
        '-threads',
        '1',
        '-preset',
        'ultrafast',
        '-g',
        '60',
        '-crf',
        '18',
        '-maxrate',
        '10M',
        '-bufsize',
        '12M',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        path,
      ],
      { timeout: 100000, stdio: ['pipe', 'ignore', 'ignore'] },
    )
    const done = once(child, 'close').then(
      ([code]) => code === 0,
      () => false,
    )
    child.stdin.on('error', () => {})
    try {
      for (let i = 0; i <= 30; i++) {
        if (child.stdin.destroyed) throw Error('encoder')
        const image = renderCard(reel.title, reel.params, art, reel.settings, i / 15)
        await new Promise<void>((ok, fail) =>
          child.stdin.write(image, (err) => (err ? fail(err) : ok())),
        )
        await setImmediate()
      }
      child.stdin.end()
      if (!(await done)) throw Error('encoder')
    } finally {
      if (child.exitCode === null) child.kill()
    }
    if (track) await verifyReelAudio(path, duration)
    videos.set(id, path)
    return await consume(id)
  } finally {
    videos.delete(id)
    await rm(dir, { recursive: true, force: true })
  }
}
