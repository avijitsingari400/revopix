import { ImagePlus, RefreshCw, Trash2, Upload as UploadIcon, Wand2 } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { fileUrl, type Config, type Upload } from '../lib/api'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']

interface Props {
  config: Config | null
  upload: Upload | null
  progress: number | null
  error: string
  onFile: (f: File) => void
  onError: (m: string) => void
  onRemove: () => void
  onGenerate: () => void
  onEdit: () => void
  generating: boolean
}

export default function Uploader({ config, upload, progress, error, onFile, onError, onRemove, onGenerate, onEdit, generating }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const max = config?.maxUploadMb ?? 15

  const take = (file?: File) => {
    if (!file) return
    if (!TYPES.includes(file.type)) return onError('Please choose a JPG, PNG or WEBP image. (On iPhone, export HEIC photos as JPG.)')
    if (file.size > max * 1024 * 1024) return onError(`That file is larger than ${max} MB.`)
    onFile(file)
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    take(e.dataTransfer.files[0])
  }

  return (
    <div id="upload" onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
      className={`card p-4 transition sm:p-6 ${over ? 'border-volt shadow-[0_0_40px_-8px_#2f7bff]' : ''}`}>
      <input ref={input} type="file" accept={TYPES.join(',')} className="sr-only" data-testid="file-input"
        onChange={(e) => { take(e.target.files?.[0]); e.target.value = '' }} />

      {!upload && progress === null && (
        <button onClick={() => input.current?.click()} className="flex w-full cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-line px-4 py-12 transition hover:border-violet">
          <ImagePlus size={40} className="text-violet" />
          <span className="font-display text-lg">Drop a photo here, or tap to choose</span>
          <span className="text-sm text-mist">JPG, PNG or WEBP, up to {max} MB. No account needed.</span>
        </button>
      )}

      {progress !== null && (
        <div className="py-12 text-center" role="status">
          <UploadIcon className="mx-auto mb-3 text-violet" />
          <p className="mb-3 text-sm">{progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Checking your photo…'}</p>
          <div className="mx-auto h-2 max-w-sm overflow-hidden rounded-full bg-line">
            <div className="h-full bg-linear-to-r from-violet to-volt transition-all" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
      )}

      {upload && progress === null && (
        <div className="grid items-center gap-5 md:grid-cols-[1.4fr_1fr]">
          <img src={fileUrl(upload.id)} alt="Your original photograph" className="mx-auto max-h-[60vh] w-auto rounded-xl" />
          <div className="space-y-4 text-left">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-mist">File</dt><dd className="truncate">{upload.name}</dd>
              <dt className="text-mist">Dimensions</dt><dd>{upload.width} × {upload.height} px</dd>
              <dt className="text-mist">Size</dt><dd>{(upload.bytes / 1024 / 1024).toFixed(2)} MB ({upload.format})</dd>
              {upload.faces !== null && (<><dt className="text-mist">Faces found</dt><dd>{upload.faces}</dd></>)}
            </dl>
            <button className="btn btn-primary w-full" onClick={onGenerate} disabled={generating || !config?.providers.length}>
              <Wand2 size={18} /> Generate AI Designs
            </button>
            {config && !config.providers.length && (
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100">
                No AI model is connected to this server yet, so designs can't be generated. Manual editing still works. The site owner can connect a model by following the README.
              </p>
            )}
            <div className="grid grid-cols-3 gap-2">
              <button className="btn btn-sm" onClick={onEdit}>Edit manually</button>
              <button className="btn btn-sm" onClick={() => input.current?.click()}><RefreshCw size={14} /> Replace</button>
              <button className="btn btn-sm" onClick={onRemove}><Trash2 size={14} /> Remove</button>
            </div>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
    </div>
  )
}
