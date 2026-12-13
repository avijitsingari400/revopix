import type { EditDoc } from './doc'

export const GRADES: Record<string, { label: string; shadow: number[]; high: number[]; sat: number; contrast: number; lift: number }> = {
  none: { label: 'None', shadow: [0, 0, 0], high: [0, 0, 0], sat: 1, contrast: 1, lift: 0 },
  tealorange: { label: 'Teal & orange', shadow: [-18, 6, 22], high: [22, 6, -18], sat: 1.05, contrast: 1.08, lift: 0 },
  natural: { label: 'Natural', shadow: [0, 0, 0], high: [3, 2, 0], sat: 1.04, contrast: 1.03, lift: 0 },
  cool: { label: 'Cool blue', shadow: [-10, 0, 20], high: [-8, 0, 14], sat: 0.95, contrast: 1.02, lift: 0 },
  warm: { label: 'Warm golden', shadow: [10, 2, -10], high: [22, 12, -14], sat: 1.06, contrast: 1, lift: 2 },
  moody: { label: 'Moody dark', shadow: [-6, -4, 6], high: [-8, -8, -4], sat: 0.8, contrast: 1.18, lift: -12 },
  vintage: { label: 'Vintage film', shadow: [14, 4, 8], high: [10, 6, -16], sat: 0.75, contrast: 0.9, lift: 12 },
  pro: { label: 'Professional', shadow: [-4, 0, 6], high: [6, 3, -2], sat: 1.08, contrast: 1.1, lift: 0 },
}

export interface Sources {
  image: CanvasImageSource
  width: number
  height: number
  mask: HTMLImageElement | null
  backdrop: HTMLImageElement | null
}

const MAX_AREA = 16_700_000 // iOS Safari canvas limit

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!

/** Three box blurs approximate a Gaussian. Written out because Safari lacks ctx.filter. */
function blurPixels(data: Uint8ClampedArray, w: number, h: number, radius: number) {
  const r = Math.round(radius)
  if (r < 1) return
  const tmp = new Uint8ClampedArray(data.length)
  const pass = (src: Uint8ClampedArray, dst: Uint8ClampedArray, len: number, lines: number, step: number, stride: number) => {
    for (let l = 0; l < lines; l++) {
      for (let c = 0; c < 4; c++) {
        const at = (i: number) => src[l * stride + Math.min(len - 1, Math.max(0, i)) * step + c]
        let sum = 0
        for (let i = -r; i <= r; i++) sum += at(i)
        for (let i = 0; i < len; i++) {
          dst[l * stride + i * step + c] = sum / (2 * r + 1)
          sum += at(i + r + 1) - at(i - r)
        }
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    pass(data, tmp, w, h, 4, w * 4)
    pass(tmp, data, h, w, w * 4, 4)
  }
}

function blurredCopy(c: HTMLCanvasElement, radius: number) {
  const out = makeCanvas(c.width, c.height)
  const ctx = ctx2d(out)
  ctx.drawImage(c, 0, 0)
  const img = ctx.getImageData(0, 0, c.width, c.height)
  blurPixels(img.data, c.width, c.height, radius)
  ctx.putImageData(img, 0, 0)
  return out
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s)
}

/** Background tools: change what is outside the person mask. */
function withBackground(src: Sources, doc: EditDoc, w: number, h: number) {
  const base = makeCanvas(w, h)
  const bctx = ctx2d(base)
  bctx.drawImage(src.image, 0, 0, w, h)
  const bg = doc.background
  if (bg.mode === 'none' || !src.mask || (bg.mode === 'image' && !src.backdrop)) return base

  let back = makeCanvas(w, h)
  const k = ctx2d(back)
  if (bg.mode === 'color') {
    k.fillStyle = bg.color
    k.fillRect(0, 0, w, h)
  } else if (bg.mode === 'image') {
    drawCover(k, src.backdrop!, w, h)
  } else {
    k.drawImage(base, 0, 0)
    if (bg.mode === 'blur') back = blurredCopy(back, (bg.amount / 100) * Math.max(w, h) * 0.025)
    else {
      const img = k.getImageData(0, 0, w, h)
      const d = img.data
      const t = bg.amount / 100
      for (let i = 0; i < d.length; i += 4) {
        if (bg.mode === 'dim') {
          d[i] *= 1 - t * 0.85; d[i + 1] *= 1 - t * 0.85; d[i + 2] *= 1 - t * 0.85
        } else {
          const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          d[i] += (l - d[i]) * t; d[i + 1] += (l - d[i + 1]) * t; d[i + 2] += (l - d[i + 2]) * t
        }
      }
      k.putImageData(img, 0, 0)
    }
  }

  const m = makeCanvas(w, h)
  const mctx = ctx2d(m)
  mctx.drawImage(src.mask, 0, 0, w, h)
  const mask = mctx.getImageData(0, 0, w, h).data
  const fg = bctx.getImageData(0, 0, w, h)
  const behind = ctx2d(back).getImageData(0, 0, w, h).data
  for (let i = 0; i < fg.data.length; i += 4) {
    const a = mask[i] / 255
    for (let c = 0; c < 3; c++) fg.data[i + c] = fg.data[i + c] * a + behind[i + c] * (1 - a)
  }
  bctx.putImageData(fg, 0, 0)
  return base
}

function adjustPixels(data: Uint8ClampedArray, doc: EditDoc) {
  const a = doc.adj
  const g = GRADES[doc.grade] ?? GRADES.none
  const s = doc.grade === 'none' ? 0 : doc.gradeStrength / 100
  const exposure = Math.pow(2, a.exposure / 100)
  const contrast = (1 + a.contrast / 125) * (1 + (g.contrast - 1) * s)
  const offset = a.brightness * 0.8 + g.lift * s
  const sat = (1 + a.saturation / 100) * (1 + (g.sat - 1) * s)
  const temp = a.temperature * 0.35
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * exposure, gr = data[i + 1] * exposure, b = data[i + 2] * exposure
    const lum = Math.min(1, (0.299 * r + 0.587 * gr + 0.114 * b) / 255)
    const hi = lum * lum, lo = (1 - lum) * (1 - lum)
    const tone = a.highlights * 0.7 * hi + a.shadows * 0.7 * lo + offset
    r = (r + tone - 128) * contrast + 128 + temp + (g.shadow[0] * lo + g.high[0] * hi) * s
    gr = (gr + tone - 128) * contrast + 128 + (g.shadow[1] * lo + g.high[1] * hi) * s
    b = (b + tone - 128) * contrast + 128 - temp + (g.shadow[2] * lo + g.high[2] * hi) * s
    const l = 0.299 * r + 0.587 * gr + 0.114 * b
    data[i] = l + (r - l) * sat
    data[i + 1] = l + (gr - l) * sat
    data[i + 2] = l + (b - l) * sat
  }
}

/** Render the edit document. The preview and the export share this function. */
export function render(src: Sources, doc: EditDoc, maxSide?: number): HTMLCanvasElement {
  let scale = maxSide ? Math.min(1, maxSide / Math.max(src.width, src.height)) : 1
  scale *= Math.min(1, Math.sqrt(MAX_AREA / (src.width * src.height * scale * scale)))
  const sw = Math.round(src.width * scale), sh = Math.round(src.height * scale)
  const base = withBackground(src, doc, sw, sh)

  // rotate, straighten and flip
  const turned = doc.quarter % 2 === 1
  const rw = turned ? sh : sw, rh = turned ? sw : sh
  const rotated = makeCanvas(rw, rh)
  const rctx = ctx2d(rotated)
  const t = (Math.abs(doc.straighten) * Math.PI) / 180
  const cover = Math.cos(t) + Math.sin(t) * Math.max(rw / rh, rh / rw)
  rctx.translate(rw / 2, rh / 2)
  rctx.rotate((doc.straighten * Math.PI) / 180)
  rctx.scale(cover * (doc.flipH ? -1 : 1), cover * (doc.flipV ? -1 : 1))
  rctx.rotate((doc.quarter * Math.PI) / 2)
  rctx.drawImage(base, -sw / 2, -sh / 2)

  // crop, resize and reposition
  const c = doc.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const cw = c.w * rw, ch = c.h * rh
  let ow = cw, oh = ch
  if (doc.width) {
    ow = doc.width * scale
    oh = (ch * ow) / cw
  }
  const fit = Math.min(1, Math.sqrt(MAX_AREA / (ow * oh)), maxSide ? maxSide / Math.max(ow, oh) : 1)
  const out = makeCanvas(ow * fit, oh * fit)
  const { width: w, height: h } = out
  const ctx = ctx2d(out)
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = doc.fill
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(rotated, c.x * rw, c.y * rh, cw, ch,
    (w - w * doc.zoom) / 2 + doc.offsetX * w, (h - h * doc.zoom) / 2 + doc.offsetY * h, w * doc.zoom, h * doc.zoom)

  // colour, sharpness and blur
  const img = ctx.getImageData(0, 0, w, h)
  adjustPixels(img.data, doc)
  if (doc.adj.sharpness > 0) {
    const soft = new Uint8ClampedArray(img.data)
    blurPixels(soft, w, h, Math.max(1, Math.max(w, h) / 1200))
    const amount = doc.adj.sharpness / 60
    for (let i = 0; i < img.data.length; i += 4)
      for (let k = 0; k < 3; k++) img.data[i + k] += (img.data[i + k] - soft[i + k]) * amount
  }
  if (doc.adj.blur > 0) blurPixels(img.data, w, h, (doc.adj.blur / 100) * Math.max(w, h) * 0.02)
  ctx.putImageData(img, 0, 0)

  // text and sticker layers, in list order
  for (const layer of doc.layers) {
    ctx.save()
    ctx.translate(layer.x * w, layer.y * h)
    ctx.rotate((layer.rotation * Math.PI) / 180)
    const px = layer.size * w
    ctx.font = `700 ${px}px "Sora Variable", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = layer.color
    if (layer.type === 'text') {
      ctx.shadowColor = 'rgba(0,0,0,.55)'
      ctx.shadowBlur = px * 0.18
    }
    layer.text.split('\n').forEach((line, i, all) => ctx.fillText(line, 0, (i - (all.length - 1) / 2) * px * 1.2))
    ctx.restore()
  }
  return out
}

export const canvasBlob = (c: HTMLCanvasElement, type: 'image/png' | 'image/jpeg') =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('This device could not export the image.'))), type, 0.95))
