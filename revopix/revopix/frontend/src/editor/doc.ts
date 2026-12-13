export interface Layer {
  id: string
  type: 'text' | 'sticker'
  text: string
  x: number // 0..1 of output width
  y: number
  size: number // fraction of output width
  color: string
  rotation: number
}

export interface EditDoc {
  quarter: number // 0..3 clockwise quarter turns
  straighten: number // degrees
  flipH: boolean
  flipV: boolean
  crop: { x: number; y: number; w: number; h: number } | null // fractions of the rotated image
  width: number | null // output width in px; null keeps source resolution
  zoom: number
  offsetX: number // fraction of width
  offsetY: number
  fill: string
  adj: Record<AdjKey, number> // -100..100 (blur and sharpness 0..100)
  grade: string
  gradeStrength: number
  background: { mode: 'none' | 'blur' | 'dim' | 'gray' | 'color' | 'image'; amount: number; color: string }
  layers: Layer[]
}

export type AdjKey = 'exposure' | 'brightness' | 'contrast' | 'highlights' | 'shadows' | 'saturation' | 'temperature' | 'sharpness' | 'blur'

export const ADJUSTMENTS: { key: AdjKey; label: string; min: number }[] = [
  { key: 'exposure', label: 'Exposure', min: -100 },
  { key: 'brightness', label: 'Brightness', min: -100 },
  { key: 'contrast', label: 'Contrast', min: -100 },
  { key: 'highlights', label: 'Highlights', min: -100 },
  { key: 'shadows', label: 'Shadows', min: -100 },
  { key: 'saturation', label: 'Saturation', min: -100 },
  { key: 'temperature', label: 'Temperature', min: -100 },
  { key: 'sharpness', label: 'Sharpness', min: 0 },
  { key: 'blur', label: 'Blur', min: 0 },
]

export const emptyDoc = (): EditDoc => ({
  quarter: 0, straighten: 0, flipH: false, flipV: false, crop: null, width: null,
  zoom: 1, offsetX: 0, offsetY: 0, fill: '#000000',
  adj: { exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, temperature: 0, sharpness: 0, blur: 0 },
  grade: 'none', gradeStrength: 80,
  background: { mode: 'none', amount: 50, color: '#1d1140' },
  layers: [],
})
