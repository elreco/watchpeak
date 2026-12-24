import { shareModel, type Settings, type ShareModel } from '../shared/shareData.ts'
import { ink, fitSize, paintShare, type Canvas, type Asset } from '../shared/shareGraphic.ts'
export { palettes, type Palette } from '../shared/shareData.ts'
export const reelModel = shareModel
export type Reel = ShareModel & Settings
export type VideoArt = Partial<Record<Asset, HTMLImageElement>>
export const width = 1080,
  height = 1920,
  fps = 30

const paths = new Map<string, Path2D>()
export function drawReel(
  c: CanvasRenderingContext2D,
  m: Reel,
  t: number,
  art: VideoArt = {},
  vertical = true,
) {
  const shape = (x: number, y: number, w: number, h: number, r: number) => {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
  }
  const draw: Canvas = {
    has: (key) => !!art[key],
    image(key, x, y, w, h, r) {
      const img = art[key]
      if (!img) return
      const scale = Math.max(w / img.width, h / img.height)
      const sw = w / scale,
        sh = h / scale
      c.save()
      shape(x, y, w, h, r)
      c.clip()
      c.drawImage(
        img,
        (img.width - sw) / 2,
        !vertical && key === 'banner' ? 0 : (img.height - sh) / 2,
        sw,
        sh,
        x,
        y,
        w,
        h,
      )
      c.restore()
    },
    wash(x, y, w, h, across, stops) {
      const shade = c.createLinearGradient(x, y, x + (across ? w : 0), y + (across ? 0 : h))
      for (const [position, color, alpha] of stops)
        shade.addColorStop(
          position,
          color +
            Math.round(alpha * 255)
              .toString(16)
              .padStart(2, '0'),
        )
      c.fillStyle = shade
      c.fillRect(x, y, w, h)
    },
    rect(x, y, w, h, r, color) {
      if (!w || !h) return
      c.fillStyle = color
      shape(x, y, w, h, r)
      c.fill()
    },
    path(d, x, y, scale, color) {
      c.save()
      c.translate(x, y)
      c.scale(scale, scale)
      c.fillStyle = color
      if (!paths.has(d)) paths.set(d, new Path2D(d))
      c.fill(paths.get(d)!)
      c.restore()
    },
    text(value, x, y, max, size, color = ink, align = 'left', bold = true, wide = false) {
      if (!value || max <= 0) return
      const fs = fitSize(value, max, size, wide)
      c.font = bold
        ? (wide ? '800 ' : '750 ') + fs + 'px "Peak Display", Figtree, sans-serif'
        : '400 ' + fs + 'px Figtree, sans-serif'
      c.fontStretch = wide ? 'semi-expanded' : 'normal'
      c.textAlign = align
      c.textBaseline = 'alphabetic'
      c.fillStyle = color
      c.fillText(value, x, y + fs * 0.35, max)
    },
    enter(at, dy, render) {
      // Reveal the real number in every frame, never a count-up from a fake score.
      const p = 1 - (1 - Math.max(0, Math.min(1, (t - at) / 0.48))) ** 3
      if (p <= 0) return
      if (p === 1) return render()
      c.save()
      c.globalAlpha *= p
      c.translate(0, (1 - p) * dy)
      render()
      c.restore()
    },
  }
  c.save()
  c.scale(c.canvas.width / (vertical ? width : 1200), c.canvas.height / (vertical ? height : 630))
  paintShare(draw, m, vertical, m)
  c.restore()
}
