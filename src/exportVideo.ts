import { drawReel, width, height, fps, type Reel, type VideoArt } from './reel.ts'
import { reelAudio } from './reelAudio.ts'
import {
  Output,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  CanvasSource,
  AudioBufferSource,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny'

const bitrate = 7_000_000

// Encode each frame against an explicit presentation timestamp, independently of screen refresh rate.
export async function exportVideo(
  m: Reel,
  art: VideoArt,
  name: string,
  signal: AbortSignal,
  progress: (percent: number) => void,
) {
  await document.fonts.ready
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const frames = m.duration * fps
  const music = m.track && (await reelAudio(m.track, m.duration, signal))
  for (const codec of ['avc', 'vp9'] as const) {
    signal.throwIfAborted()
    const mp4 = codec === 'avc'
    if (!(await canEncodeVideo(codec, { width, height, bitrate }))) continue
    const sound = { codec: mp4 ? ('aac' as const) : ('opus' as const), bitrate: 128000 }
    if (
      music &&
      !(await canEncodeAudio(sound.codec, {
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: sound.bitrate,
      }))
    )
      continue
    const target = new BufferTarget()
    const out = new Output({
      format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
      target,
    })
    const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
    out.addVideoTrack(source, { frameRate: fps })
    const audio = music && new AudioBufferSource(sound)
    if (audio) out.addAudioTrack(audio)
    try {
      await out.start()
      if (audio && music) {
        await audio.add(music)
        audio.close()
      }
      for (let i = 0; i < frames; i++) {
        signal.throwIfAborted()
        if (i <= 2 * fps) drawReel(ctx, m, i / fps, art)
        await source.add(i / fps, 1 / fps)
        if (i % 4 === 0) {
          progress(Math.floor((100 * i) / frames))
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      }
      source.close()
      await out.finalize()
      if (target.buffer?.byteLength)
        return new File([target.buffer], name + (mp4 ? '.mp4' : '.webm'), {
          type: mp4 ? 'video/mp4' : 'video/webm',
        })
    } catch {
      await out.cancel().catch(() => {})
      signal.throwIfAborted()
    }
  }
  // Older Safari / Firefox may support recording even when there is no VideoEncoder.
  signal.throwIfAborted()
  if (typeof MediaRecorder === 'undefined') throw Error('video')
  const mimeType = [
    music ? 'video/mp4;codecs=avc1.42E028,mp4a.40.2' : 'video/mp4;codecs=avc1.42E028',
    'video/mp4',
    music ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8',
    'video/webm',
  ].find((t) => MediaRecorder.isTypeSupported(t))
  if (!mimeType || !canvas.captureStream) throw Error('video')
  drawReel(ctx, m, 0, art)
  const stream = canvas.captureStream(fps)
  let context: AudioContext | undefined
  let song: AudioBufferSourceNode | undefined
  try {
    if (music) {
      context = new AudioContext({ sampleRate: 48000 })
      if (context.state !== 'running') {
        await Promise.race([context.resume(), new Promise<void>((resolve) => setTimeout(resolve, 2000))])
        if (String(context.state) !== 'running') throw Error('audio')
      }
      const dest = context.createMediaStreamDestination()
      song = context.createBufferSource()
      song.buffer = music
      song.connect(dest)
      stream.addTrack(dest.stream.getAudioTracks()[0])
    }
    signal.throwIfAborted()
    return await new Promise<File>((resolve, reject) => {
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate })
      const parts: Blob[] = []
      let timer = 0,
        interrupted = false
      const stop = () => {
        clearTimeout(timer)
        if (rec.state !== 'inactive') rec.stop()
      }
      const cleanup = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', stop)
      }
      rec.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data)
      }
      rec.onerror = () => {
        cleanup()
        reject(Error('video'))
      }
      rec.onstop = () => {
        cleanup()
        if (interrupted || signal.aborted || !parts.length) return reject(Error('video'))
        const mp4 = rec.mimeType.startsWith('video/mp4')
        resolve(
          new File(parts, name + (mp4 ? '.mp4' : '.webm'), { type: mp4 ? 'video/mp4' : 'video/webm' }),
        )
      }
      rec.start()
      song?.start()
      signal.addEventListener('abort', stop, { once: true })
      const begin = performance.now()
      const frame = () => {
        const t = (performance.now() - begin) / 1000
        if (document.hidden || (context && context.state !== 'running')) interrupted = true
        if (t >= m.duration || interrupted) return stop()
        drawReel(ctx, m, t, art)
        progress(Math.floor((t / m.duration) * 100))
        timer = window.setTimeout(frame, 1000 / fps)
      }
      frame()
    })
  } finally {
    stream.getTracks().forEach((track) => track.stop())
    void context?.close()
  }
}
