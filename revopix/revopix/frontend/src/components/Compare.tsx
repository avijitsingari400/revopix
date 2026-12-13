import { useState } from 'react'
import { fileUrl } from '../lib/api'

export default function Compare({ before, after, label }: { before: string; after: string; label: string }) {
  const [pos, setPos] = useState(50)
  return (
    <figure className="mx-auto w-fit max-w-full">
      <div className="relative overflow-hidden rounded-xl bg-black">
        <img src={fileUrl(after)} alt={`${label}, redesigned`} className="block max-h-[65vh] max-w-full" />
        <img src={fileUrl(before)} alt="Original photograph" className="absolute inset-0 h-full w-full object-contain" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${pos}%` }} />
        <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-0.5 text-xs">Original</span>
        <span className="absolute right-2 top-2 rounded bg-black/70 px-2 py-0.5 text-xs">{label}</span>
      </div>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} aria-label="Before and after position" />
    </figure>
  )
}
