import { useEffect, useState } from 'react'
import type { Asset, Art } from '../shared/shareGraphic.ts'
import type { VideoArt } from './reel.ts'

async function load(id: string, signal: AbortSignal) {
  const art: VideoArt = {}
  const response = await fetch('/ui/share-art/' + id, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
  })
  if (!response.ok) throw Error('art')
  const { poster, banner } = await response.json()
  const urls: Art = {
    poster,
    banner,
    TVmaze: import.meta.env.HAS_TVMAZE_LOGO ? '/sources/tvmaze.png' : undefined,
    AlloCiné: import.meta.env.HAS_ALLOCINE_LOGO ? '/sources/allocine.png' : undefined,
    RAWG: import.meta.env.HAS_RAWG_LOGO ? '/sources/rawg.png' : undefined,
  }
  await Promise.allSettled(
    (Object.keys(urls) as Asset[]).map(async (name) => {
      const url = urls[name]
      if (
        typeof url !== 'string' ||
        (!url.startsWith('data:image/jpeg;base64,') && !url.startsWith('/sources/'))
      )
        return
      const img = new Image()
      img.src = url
      await img.decode()
      if (!signal.aborted) art[name] = img
    }),
  )
  return art
}

export function useShareArt(id: string) {
  const [images, setImages] = useState<{ id: string; art: VideoArt }>()
  const ready = images?.id === id
  useEffect(() => {
    if (ready || !id) return
    const controller = new AbortController()
    void load(id, controller.signal)
      .catch(() => ({}))
      .then((art) => {
        if (!controller.signal.aborted) setImages({ id, art })
      })
    return () => controller.abort()
  }, [id, ready])
  return { art: ready ? images.art : undefined, reload: () => setImages(undefined) }
}
