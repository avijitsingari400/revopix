import { Crop, Download, Eye, FlipHorizontal2, FlipVertical2, Redo2, RotateCcw, RotateCw, Save, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { fileUrl, maskUrl, saveBlob } from '../lib/api'
import { ADJUSTMENTS, emptyDoc, type EditDoc, type Layer } from './doc'
import { canvasBlob, GRADES, render, type Sources } from './render'
import { useHistory } from './useHistory'

const STICKERS = ['✨', '⭐', '❤️', '🔥', '🎉', '👑', '🌸', '📸', '☀️', '🦋']
const TABS = ['Adjust', 'Transform', 'Colour', 'Background', 'Layers'] as const
type Rect = NonNullable<EditDoc['crop']>

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Could not load the image. It may have expired.'))
    img.src = url
  })

interface Props {
  imageId: string
  originalId: string
  title: string
  backgroundTools: boolean
  onSave: (blob: Blob) => Promise<void>
  onClose: () => void
}

export default function Editor({ imageId, originalId, title, backgroundTools, onSave, onClose }: Props) {
  const { doc, live, commit, push, undo, redo, canUndo, canRedo } = useHistory<EditDoc>(emptyDoc)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Adjust')
  const [src, setSrc] = useState<Sources | null>(null)
  const [cropping, setCropping] = useState<Rect | null>(null)
  const [showOriginal, setShowOriginal] = useState(false)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [widthText, setWidthText] = useState<string | null>(null)
  const view = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; layer?: string } | null>(null)

  useEffect(() => {
    loadImage(fileUrl(imageId))
      .then((image) => setSrc({ image, width: image.naturalWidth, height: image.naturalHeight, mask: null, backdrop: null }))
      .catch((e) => setMessage(e.message))
  }, [imageId])

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  // Redraw at preview size, at most once per frame.
  useEffect(() => {
    if (!src) return
    const frame = requestAnimationFrame(() => {
      const shown = cropping ? { ...doc, crop: null, width: null, zoom: 1, offsetX: 0, offsetY: 0, layers: [] } : doc
      const out = render(src, shown, 1000)
      const c = view.current!
      c.width = out.width
      c.height = out.height
      c.getContext('2d')!.drawImage(out, 0, 0)
    })
    return () => cancelAnimationFrame(frame)
  }, [src, doc, cropping !== null])

  const point = (e: PointerEvent) => {
    const r = view.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const down = (e: PointerEvent) => {
    const p = point(e)
    if (cropping) {
      drag.current = p
      setCropping({ x: p.x, y: p.y, w: 0, h: 0 })
    } else if (tab === 'Layers') {
      const hit = [...doc.layers].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]
      if (!hit || Math.hypot(hit.x - p.x, hit.y - p.y) > 0.25) return
      setSelected(hit.id)
      drag.current = { ...p, layer: hit.id }
    } else return
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = point(e)
    if (d.layer) live((v) => ({ ...v, layers: v.layers.map((l) => (l.id === d.layer ? { ...l, x: p.x, y: p.y } : l)) }))
    else setCropping({ x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) })
  }
  const up = () => { drag.current = null; commit() }

  const presetCrop = (ratio: number) => {
    const c = view.current!
    const own = c.width / c.height
    const w = ratio < own ? ratio / own : 1
    const h = ratio < own ? 1 : own / ratio
    setCropping({ x: (1 - w) / 2, y: (1 - h) / 2, w, h })
  }
  const applyCrop = () => {
    if (cropping && cropping.w > 0.05 && cropping.h > 0.05) push((v) => ({ ...v, crop: cropping, width: null }))
    setCropping(null)
  }
  // Turning or flipping invalidates a crop rectangle, so it is cleared.
  const transform = (fn: (v: EditDoc) => Partial<EditDoc>) => { setCropping(null); push((v) => ({ ...v, ...fn(v), crop: null, width: null })) }

  const setBackground = async (mode: EditDoc['background']['mode'], backdrop?: File) => {
    if (!src) return
    try {
      let next = src
      if (mode !== 'none' && !next.mask) {
        setBusy('Finding the person…')
        next = { ...next, mask: await loadImage(maskUrl(imageId)) }
      }
      if (backdrop) next = { ...next, backdrop: await loadImage(URL.createObjectURL(backdrop)) }
      setSrc(next)
      push((v) => ({ ...v, background: { ...v.background, mode } }))
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const addLayer = (type: Layer['type'], text: string) => {
    const id = Math.random().toString(36).slice(2)
    push((v) => ({ ...v, layers: [...v.layers, { id, type, text, x: 0.5, y: type === 'text' ? 0.85 : 0.3, size: type === 'text' ? 0.08 : 0.14, color: '#ffffff', rotation: 0 }] }))
    setSelected(id)
  }
  const layer = doc.layers.find((l) => l.id === selected)
  const setLayer = (patch: Partial<Layer>) => live((v) => ({ ...v, layers: v.layers.map((l) => (l.id === selected ? { ...l, ...patch } : l)) }))
  const raise = (id: string, by: number) => push((v) => {
    const list = [...v.layers]
    const i = list.findIndex((l) => l.id === id)
    const j = i + by
    if (j < 0 || j >= list.length) return v
    ;[list[i], list[j]] = [list[j], list[i]]
    return { ...v, layers: list }
  })

  const run = async (label: string, fn: () => Promise<void>) => {
    if (!src) return
    setBusy(label)
    setMessage('')
    await new Promise((r) => setTimeout(r, 30)) // let the label paint before heavy work
    try { await fn() } catch (e) { setMessage((e as Error).message) } finally { setBusy('') }
  }
  const exportAs = (ext: 'jpg' | 'jpeg' | 'png') => run('Exporting…', async () => {
    saveBlob(await canvasBlob(render(src!, doc), ext === 'png' ? 'image/png' : 'image/jpeg'), `revopix-edit.${ext}`)
  })
  const save = () => run('Saving…', async () => {
    const canvas = render(src!, doc)
    let blob = await canvasBlob(canvas, 'image/png')
    if (blob.size > 14 * 1024 * 1024) blob = await canvasBlob(canvas, 'image/jpeg')
    await onSave(blob)
    setMessage('Saved to your gallery.')
  })

  const applyWidth = () => {
    if (widthText === null) return
    const n = Math.round(+widthText)
    push((v) => ({ ...v, width: n ? Math.min(6000, Math.max(64, n)) : null }))
    setWidthText(null)
  }

  const slider = (label: string, value: number, min: number, max: number, onChange: (v: number) => void, step = 1) => (
    <label className="block text-xs text-mist" key={label}>
      <span className="flex justify-between"><span>{label}</span><span className="tabular-nums">{Math.round(value * 100) / 100}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} onPointerUp={commit} onKeyUp={commit} />
    </label>
  )

  const outputW = doc.width ?? (src ? Math.round((doc.quarter % 2 ? src.height : src.width) * (doc.crop?.w ?? 1)) : 0)

  return (
    <div role="dialog" aria-modal="true" aria-label="Photo editor" className="fixed inset-0 z-50 flex flex-col bg-ink">
      <header className="flex flex-wrap items-center gap-2 border-b border-line p-2">
        <button className="btn btn-sm" onClick={onClose} aria-label="Close editor"><X size={16} /></button>
        <h2 className="mr-auto truncate font-display text-sm">Editing: {title}</h2>
        <button className="btn btn-sm" onClick={undo} disabled={!canUndo} aria-label="Undo"><Undo2 size={16} /></button>
        <button className="btn btn-sm" onClick={redo} disabled={!canRedo} aria-label="Redo"><Redo2 size={16} /></button>
        <button className="btn btn-sm" onClick={() => { setCropping(null); push(emptyDoc) }}>Reset</button>
        <button className="btn btn-sm select-none touch-none" aria-pressed={showOriginal}
          onPointerDown={() => setShowOriginal(true)} onPointerUp={() => setShowOriginal(false)} onPointerLeave={() => setShowOriginal(false)}
          onKeyDown={(e) => e.key === ' ' && setShowOriginal(true)} onKeyUp={() => setShowOriginal(false)}>
          <Eye size={16} /> <span className="sr-only sm:not-sr-only">Hold: original</span>
        </button>
        <button className="btn btn-sm btn-primary" onClick={save} disabled={!src || !!busy}><Save size={16} /> Save</button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative flex min-h-0 flex-1 items-center justify-center p-3">
          <div className="relative inline-flex max-h-full max-w-full">
            <canvas ref={view} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              className={`max-h-[48dvh] max-w-full lg:max-h-[calc(100dvh-90px)] ${cropping ? 'cursor-crosshair touch-none' : tab === 'Layers' ? 'cursor-move touch-none' : ''}`} />
            {cropping && (
              <div className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.55)]"
                style={{ left: `${cropping.x * 100}%`, top: `${cropping.y * 100}%`, width: `${cropping.w * 100}%`, height: `${cropping.h * 100}%` }} />
            )}
            {showOriginal && <img src={fileUrl(originalId)} alt="Original" className="absolute inset-0 h-full w-full bg-ink object-contain" />}
          </div>
          {(busy || !src) && <div role="status" className="absolute rounded-full bg-black/80 px-4 py-2 text-sm">{busy || message || 'Loading…'}</div>}
        </div>

        <aside className="flex max-h-[42dvh] w-full flex-col border-t border-line bg-panel lg:max-h-none lg:w-80 lg:border-l lg:border-t-0">
          <nav className="flex shrink-0 gap-1 overflow-x-auto p-2">
            {TABS.map((t) => <button key={t} className="chip shrink-0" aria-pressed={tab === t} onClick={() => { setTab(t); setCropping(null) }}>{t}</button>)}
          </nav>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {message && <p role="status" className="rounded-lg bg-violet/15 p-2 text-xs">{message}</p>}

            {tab === 'Adjust' && ADJUSTMENTS.map((a) => slider(a.label, doc.adj[a.key], a.min, 100, (v) => live((d) => ({ ...d, adj: { ...d.adj, [a.key]: v } }))))}

            {tab === 'Transform' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn btn-sm" onClick={() => transform((v) => ({ quarter: (v.quarter + 3) % 4 }))}><RotateCcw size={15} /> Rotate left</button>
                  <button className="btn btn-sm" onClick={() => transform((v) => ({ quarter: (v.quarter + 1) % 4 }))}><RotateCw size={15} /> Rotate right</button>
                  <button className="btn btn-sm" onClick={() => transform((v) => ({ flipH: !v.flipH }))}><FlipHorizontal2 size={15} /> Flip H</button>
                  <button className="btn btn-sm" onClick={() => transform((v) => ({ flipV: !v.flipV }))}><FlipVertical2 size={15} /> Flip V</button>
                </div>
                {slider('Straighten (°)', doc.straighten, -15, 15, (v) => live((d) => ({ ...d, straighten: v })), 0.5)}
                <div className="flex flex-wrap gap-2">
                  <button className="chip" onClick={() => setCropping({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 })}><Crop size={13} className="mr-1 inline" />Free crop</button>
                  {cropping && [['1:1', 1], ['4:5', 0.8], ['3:4', 0.75], ['16:9', 16 / 9]].map(([l, r]) => <button key={l} className="chip" onClick={() => presetCrop(r as number)}>{l}</button>)}
                  {cropping && <button className="btn btn-sm btn-primary" onClick={applyCrop}>Apply crop</button>}
                  {cropping && <button className="btn btn-sm" onClick={() => setCropping(null)}>Cancel</button>}
                  {doc.crop && !cropping && <button className="chip" onClick={() => push((v) => ({ ...v, crop: null, width: null }))}>Remove crop</button>}
                </div>
                {cropping && <p className="text-xs text-mist">Drag on the photo to draw the crop area.</p>}
                <label className="block text-xs text-mist">Resize: width in pixels
                  <input type="number" inputMode="numeric" min={64} max={6000} className="field mt-1" value={widthText ?? (outputW || '')}
                    onChange={(e) => setWidthText(e.target.value)} onBlur={applyWidth} onKeyDown={(e) => e.key === 'Enter' && applyWidth()} />
                </label>
                <p className="pt-2 text-xs font-medium">Image positioning</p>
                {slider('Zoom', doc.zoom, 0.5, 3, (v) => live((d) => ({ ...d, zoom: v })), 0.01)}
                {slider('Move horizontally', doc.offsetX, -0.5, 0.5, (v) => live((d) => ({ ...d, offsetX: v })), 0.01)}
                {slider('Move vertically', doc.offsetY, -0.5, 0.5, (v) => live((d) => ({ ...d, offsetY: v })), 0.01)}
                <label className="flex items-center gap-2 text-xs text-mist">Fill colour <input type="color" value={doc.fill} onChange={(e) => live((v) => ({ ...v, fill: e.target.value }))} onBlur={commit} /></label>
              </>
            )}

            {tab === 'Colour' && (
              <>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(GRADES).map(([id, g]) => <button key={id} className="chip" aria-pressed={doc.grade === id} onClick={() => push((v) => ({ ...v, grade: id }))}>{g.label}</button>)}
                </div>
                {slider('Grade strength', doc.gradeStrength, 0, 100, (v) => live((d) => ({ ...d, gradeStrength: v })))}
              </>
            )}

            {tab === 'Background' && (backgroundTools ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {(['none', 'blur', 'dim', 'gray', 'color'] as const).map((m) => <button key={m} className="chip capitalize" aria-pressed={doc.background.mode === m} onClick={() => setBackground(m)}>{m === 'gray' ? 'B&W' : m}</button>)}
                  <label className="chip flex items-center" aria-pressed={doc.background.mode === 'image'}>Own image
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && setBackground('image', e.target.files[0])} />
                  </label>
                </div>
                {slider('Amount', doc.background.amount, 0, 100, (v) => live((d) => ({ ...d, background: { ...d.background, amount: v } })))}
                {doc.background.mode === 'color' && <input type="color" aria-label="Background colour" value={doc.background.color} onChange={(e) => live((v) => ({ ...v, background: { ...v.background, color: e.target.value } }))} onBlur={commit} />}
                <p className="text-xs text-mist">Works on people. Edges around fine hair may need a second look.</p>
              </>
            ) : <p className="text-sm text-mist">Background tools are off on this server: the segmentation model is not installed.</p>)}

            {tab === 'Layers' && (
              <>
                <button className="btn btn-sm" onClick={() => addLayer('text', 'Your text')}>Add text</button>
                <div className="flex flex-wrap gap-1">{STICKERS.map((s) => <button key={s} className="btn btn-sm text-lg" onClick={() => addLayer('sticker', s)} aria-label={`Add sticker ${s}`}>{s}</button>)}</div>
                <ul className="space-y-1">
                  {[...doc.layers].reverse().map((l) => (
                    <li key={l.id} className={`flex items-center gap-1 rounded-lg border p-1 ${l.id === selected ? 'border-violet' : 'border-line'}`}>
                      <button className="min-w-0 flex-1 cursor-pointer truncate px-2 text-left text-sm" onClick={() => setSelected(l.id)}>{l.text || '(empty)'}</button>
                      <button className="btn btn-sm" onClick={() => raise(l.id, 1)} aria-label="Move layer up">↑</button>
                      <button className="btn btn-sm" onClick={() => raise(l.id, -1)} aria-label="Move layer down">↓</button>
                      <button className="btn btn-sm" onClick={() => push((v) => ({ ...v, layers: v.layers.filter((x) => x.id !== l.id) }))} aria-label="Delete layer"><X size={14} /></button>
                    </li>
                  ))}
                </ul>
                {layer && (
                  <div className="space-y-2">
                    {layer.type === 'text' && <textarea className="field" rows={2} value={layer.text} onChange={(e) => setLayer({ text: e.target.value })} onBlur={commit} aria-label="Layer text" />}
                    {layer.type === 'text' && <label className="flex items-center gap-2 text-xs text-mist">Colour <input type="color" value={layer.color} onChange={(e) => setLayer({ color: e.target.value })} onBlur={commit} /></label>}
                    {slider('Size', layer.size, 0.02, 0.5, (v) => setLayer({ size: v }), 0.005)}
                    {slider('Angle', layer.rotation, -180, 180, (v) => setLayer({ rotation: v }))}
                    <p className="text-xs text-mist">Drag it on the photo to move it.</p>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2 border-t border-line p-2">
            <Download size={15} className="text-mist" />
            {(['jpg', 'jpeg', 'png'] as const).map((f) => <button key={f} className="btn btn-sm flex-1 uppercase" disabled={!src || !!busy} onClick={() => exportAs(f)}>{f}</button>)}
          </div>
        </aside>
      </div>
    </div>
  )
}
