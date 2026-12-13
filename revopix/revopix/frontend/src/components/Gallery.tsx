import { Check, Columns2, Download, Eye, Pencil, RefreshCw } from 'lucide-react'
import { downloadUrl, fileUrl, type Job } from '../lib/api'

interface Props {
  jobs: Job[]
  format: string
  selected: string | null
  onFormat: (f: string) => void
  onPreview: (j: Job) => void
  onCompare: (j: Job) => void
  onSelect: (j: Job) => void
  onEdit: (j: Job) => void
  onRegenerate: (j: Job) => void
}

export default function Gallery({ jobs, format, selected, onFormat, onPreview, onCompare, onSelect, onEdit, onRegenerate }: Props) {
  const done = jobs.filter((j) => j.status === 'done').length
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-xl font-semibold">Your designs <span className="text-sm font-normal text-mist" role="status">{done} of {jobs.length} ready</span></h3>
        <label className="flex items-center gap-2 text-xs text-mist">Download as
          <select className="field w-24" value={format} onChange={(e) => onFormat(e.target.value)}>
            <option value="jpg">JPG</option><option value="jpeg">JPEG</option><option value="png">PNG</option>
          </select>
        </label>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {jobs.map((j) => (
          <li key={j.id} data-status={j.status} className={`card overflow-hidden ${selected === j.id ? 'border-violet ring-2 ring-violet' : ''}`}>
            <div className="relative flex aspect-[4/5] items-center justify-center bg-black/60">
              {j.status === 'done' && j.resultId && <img src={fileUrl(j.resultId)} alt={j.name} loading="lazy" className="h-full w-full object-contain" />}
              {(j.status === 'queued' || j.status === 'running') && (
                <div className="w-2/3 text-center text-sm text-mist" role="status">
                  <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-violet" />
                  {j.status === 'queued' ? 'Waiting in queue' : j.progress !== null ? `Generating ${Math.round(j.progress * 100)}%` : 'Generating…'}
                  {j.progress !== null && <div className="mt-2 h-1.5 rounded bg-line"><div className="h-full rounded bg-violet" style={{ width: `${j.progress * 100}%` }} /></div>}
                </div>
              )}
              {j.status === 'error' && (
                <div className="p-4 text-center">
                  <p className="mb-3 text-sm text-red-200" role="alert">{j.error}</p>
                  {j.retryable && <button className="btn btn-sm" onClick={() => onRegenerate(j)}><RefreshCw size={14} /> Retry</button>}
                </div>
              )}
              {selected === j.id && <span className="absolute left-2 top-2 rounded-full bg-violet p-1"><Check size={14} /></span>}
            </div>
            <div className="p-3">
              <p className="flex items-center justify-between gap-2 text-sm font-medium">
                <span>{j.name}</span>
                {j.similarity !== null && <span className="text-xs font-normal text-mist" title="Estimated face similarity to your original (SFace cosine score). A guide, not a guarantee. It reads higher when your original face is blended back in.">
                  Face match: {j.similarity >= 0.6 ? 'high' : j.similarity >= 0.363 ? 'moderate' : 'low'} ({j.similarity.toFixed(2)})
                </span>}
              </p>
              {j.faceNote && <p className="mt-1 text-xs text-amber-200">{j.faceNote}</p>}
              {j.status === 'done' && j.resultId && (
                <div className="mt-2 grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-3 [&>*]:px-1.5">
                  <button className="btn btn-sm" onClick={() => onPreview(j)}><Eye size={14} /> Preview</button>
                  <button className="btn btn-sm" aria-pressed={selected === j.id} onClick={() => onSelect(j)}><Check size={14} /> Select</button>
                  <button className="btn btn-sm" onClick={() => onEdit(j)}><Pencil size={14} /> Edit</button>
                  {j.design !== 'edited'
                    ? <button className="btn btn-sm" onClick={() => onRegenerate(j)} aria-label={`Regenerate ${j.name}`}><RefreshCw size={14} /> Regenerate</button>
                    : <span />}
                  <a className="btn btn-sm btn-primary" href={downloadUrl(j.resultId, format)} download aria-label={`Download ${j.name}`}><Download size={14} /> Download</a>
                  <button className="btn btn-sm" onClick={() => onCompare(j)}><Columns2 size={14} /> Compare</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
