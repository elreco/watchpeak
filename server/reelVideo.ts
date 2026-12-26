import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { renderCard } from './share.ts'
import type { Art } from '../shared/shareGraphic.ts'
import type { reelContent } from '../shared/reels.ts'

type Content = ReturnType<typeof reelContent>
// Only the running job can create a URL. Never take a path or a URL from a user.
const videos = new Map<string, string>()
export const activeVideo = (id: string) => videos.get(id)
export async function withVideo<T>(reel: Content, art: Art, consume: (id: string) => Promise<T>) {
  if (!reel.valid || ![5, 7, 10, 15].includes(reel.settings.duration)) throw Error('invalid')
  const dir = await mkdtemp(join(tmpdir(), 'wp-reel-'))
  const id = randomBytes(32).toString('hex') + '.mp4'
  const path = join(dir, id)
  const { duration } = reel.settings
  try {
    // Encode just the entrance, then hold the last frame in the encoder. No
    // browser, no stored MP4 on Supabase and never an array of decoded frames.
    const child = spawn(
      process.env.FFMPEG_PATH || 'ffmpeg',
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
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=48000:cl=stereo',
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
    videos.set(id, path)
    return await consume(id)
  } finally {
    videos.delete(id)
    await rm(dir, { recursive: true, force: true })
  }
}
