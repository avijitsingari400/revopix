import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto max-h-[92dvh] w-[min(960px,94vw)] rounded-2xl border border-line bg-panel p-0 text-inherit backdrop:bg-black/80">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel p-3">
        <h2 className="font-display font-semibold">{title}</h2>
        <button className="btn btn-sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>
      <div className="p-4">{children}</div>
    </dialog>
  )
}
