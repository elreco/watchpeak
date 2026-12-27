import { recordings, type Track } from '../shared/reelMusic.ts'

export async function reelAudio(track: Track, duration: number, signal: AbortSignal) {
  const response = await fetch('/music/' + track + '.mp3', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  if (!response.ok) throw Error('audio')
  const bytes = await response.arrayBuffer()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== recordings[track].sha256)
    throw Error('audio')
  const ctx = new OfflineAudioContext(2, duration * 48000, 48000)
  const song = ctx.createBufferSource()
  song.buffer = await ctx.decodeAudioData(bytes)
  if (song.buffer.duration < duration) throw Error('audio')
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, 0).linearRampToValueAtTime(1, 0.025)
  gain.gain.setValueAtTime(1, duration - 0.35).linearRampToValueAtTime(0, duration)
  song.connect(gain).connect(ctx.destination)
  song.start()
  signal.throwIfAborted()
  return ctx.startRendering()
}
