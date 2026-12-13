import { Download, Menu, Pencil, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import Compare from './components/Compare'
import Gallery from './components/Gallery'
import Modal from './components/Modal'
import { Categories, Faq, Features, HowItWorks, Privacy, Showcase } from './components/Sections'
import Studio, { type Settings } from './components/Studio'
import Uploader from './components/Uploader'
import Editor from './editor/Editor'
import * as api from './lib/api'
import type { Config, Job, Upload } from './lib/api'

const NAV = [['Studio', '#studio'], ['Designs', '#designs'], ['How it works', '#how'], ['Features', '#features'], ['FAQ', '#faq']]
const scrollTo = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50)

export default function App() {
  const [config, setConfig] = useState<Config | null>(null)
  const [serverDown, setServerDown] = useState(false)
  const [upload, setUpload] = useState<Upload | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [studioError, setStudioError] = useState('')
  const [jobs, setJobs] = useState<Job[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [reference, setReference] = useState<{ id: string; name: string } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [format, setFormat] = useState('jpg')
  const [modal, setModal] = useState<{ kind: 'preview' | 'compare'; jobId: string } | { kind: 'privacy' } | null>(null)
  const [editing, setEditing] = useState<{ imageId: string; title: string } | null>(null)
  const [menu, setMenu] = useState(false)
  const [strength, setStrength] = useState(1)
  const session = useRef<string | null>(null)
  const [settings, setSettings] = useState<Settings>({
    designs: ['dslr', 'cinematic', 'studio', 'golden'], provider: '', modifiers: {}, prompt: '', negativePrompt: '',
    preservation: 'strict', restoreFace: true, faceReference: true, keepResolution: true,
  })
  const patch = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }))

  const loadConfig = useCallback(() => {
    api.getConfig().then((c) => { setConfig(c); setServerDown(false) }).catch(() => setServerDown(true))
  }, [])
  useEffect(loadConfig, [loadConfig])

  useEffect(() => {
    const leave = (e: PageTransitionEvent) => { if (!e.persisted && session.current) api.beaconDelete(session.current) }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])

  // Poll while anything is in flight. A dropped connection just means we try again.
  const pending = jobs.filter((j) => j.status === 'queued' || j.status === 'running').map((j) => j.id).join(',')
  useEffect(() => {
    if (!pending) return
    const ids = pending.split(',')
    let stop = false
    let timer: number
    const tick = async () => {
      try {
        const { jobs: fresh } = await api.getJobs(ids)
        if (stop) return
        setStudioError('')
        setJobs((list) => list.map((j) => !ids.includes(j.id) ? j : fresh.find((f) => f.id === j.id)
          ?? { ...j, status: 'error', error: 'The server no longer has this job. Please retry.', retryable: true }))
      } catch {
        if (!stop) setStudioError('Connection lost. Retrying…')
      }
      if (!stop) timer = window.setTimeout(tick, 1500)
    }
    timer = window.setTimeout(tick, 800)
    return () => { stop = true; clearTimeout(timer) }
  }, [pending])

  const reset = () => {
    if (session.current) api.deleteUpload(session.current).catch(() => {})
    session.current = null
    setUpload(null); setJobs([]); setReference(null); setSelected(null); setError(''); setStudioError('')
  }

  const onFile = async (file: File) => {
    setError('')
    setProgress(0)
    try {
      const up = await api.uploadImage(file, file.name, setProgress)
      reset()
      session.current = up.id
      setUpload(up)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setProgress(null)
    }
  }

  const onReference = async (file: File | null) => {
    setReference(null)
    if (!file || !upload) return
    try {
      const up = await api.uploadImage(file, file.name, () => {}, upload.id)
      setReference({ id: up.id, name: file.name })
    } catch (e) {
      setStudioError((e as Error).message)
    }
  }

  const provider = config?.providers.find((p) => p.id === settings.provider) ?? config?.providers[0]
  const blocked = !config?.providers.length ? 'No AI model is connected to this server yet.'
    : !upload ? 'Upload a photo first.'
    : !settings.designs.length ? 'Choose at least one design.'
    : settings.designs.includes('custom') && !settings.prompt.trim() && !Object.values(settings.modifiers).some((v) => v.trim()) ? 'Custom design needs your instructions.'
    : ''

  const request = async (designs: string[], replace?: string) => {
    if (!upload || !provider) return
    setStudioError('')
    setSubmitting(true)
    try {
      const { jobs: created } = await api.generate({
        imageId: upload.id, designs, provider: provider.id,
        modifiers: Object.fromEntries(Object.entries(settings.modifiers).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)),
        prompt: settings.prompt, negativePrompt: settings.negativePrompt, preservation: settings.preservation,
        restoreFace: settings.restoreFace, faceReference: settings.faceReference, keepResolution: settings.keepResolution,
        referenceId: provider.references ? reference?.id ?? null : null,
      })
      setJobs((list) => replace ? list.map((j) => (j.id === replace ? created[0] : j)) : [...created, ...list])
      if (!replace) scrollTo('results')
    } catch (e) {
      setStudioError((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  const generateSelected = () => {
    if (blocked) { setStudioError(blocked); scrollTo('studio'); return }
    request(settings.designs)
  }

  const saveEdit = async (blob: Blob) => {
    if (!upload) return
    const ext = blob.type === 'image/png' ? 'png' : 'jpg'
    const up = await api.uploadImage(blob, `edit.${ext}`, () => {}, upload.id)
    setJobs((list) => [{ id: up.id, design: 'edited', name: `Edited: ${editing?.title ?? 'photo'}`.slice(0, 48), status: 'done', progress: null, error: '', retryable: false, resultId: up.id, rawId: up.id, similarity: null, faceNote: '' }, ...list])
  }

  const modalJob = modal && modal.kind !== 'privacy' ? jobs.find((j) => j.id === modal.jobId) : undefined
  const pick = jobs.find((j) => j.id === selected)
  const results = jobs.filter((j) => j.status === 'done' && j.resultId)
  const ttl = config?.fileTtlMinutes ?? 30
  const logo = (
    <a href="#top" className="flex items-center gap-2 font-display text-lg font-bold">
      <img src="/favicon.svg" alt="" width={28} height={28} />Revo<span className="-ml-2 bg-linear-to-r from-violet to-volt bg-clip-text text-transparent">Pix</span>
    </a>
  )

  return (
    <div id="top">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur">
        <nav className="wrap flex h-16 items-center justify-between">
          {logo}
          <div className="hidden items-center gap-6 text-sm text-mist md:flex">
            {NAV.map(([l, h]) => <a key={h} href={h} className="hover:text-white">{l}</a>)}
            <a href="#upload" className="btn btn-sm btn-primary">Start Creating</a>
          </div>
          <button className="btn btn-sm md:hidden" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Menu">{menu ? <X size={18} /> : <Menu size={18} />}</button>
        </nav>
        {menu && <div className="wrap flex flex-col pb-3 md:hidden">{NAV.map(([l, h]) => <a key={h} href={h} onClick={() => setMenu(false)} className="py-3 text-sm">{l}</a>)}</div>}
      </header>

      <main>
        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_60%_at_20%_0%,rgba(139,92,246,.28),transparent),radial-gradient(50%_50%_at_90%_20%,rgba(47,123,255,.2),transparent)]" />
          <div className="wrap py-12 text-center sm:py-20">
            <p className="mb-4 font-display text-sm tracking-wide text-violet">Reimagine Every Pixel.</p>
            <h1 className="mx-auto max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-6xl">Transform Your Photos with AI</h1>
            <p className="mx-auto mt-4 max-w-xl text-mist">Upload your photo, explore creative designs, customize every detail, and bring your imagination to life.</p>
            <a href="#upload" className="btn btn-primary mt-7 px-8">Start Creating</a>
            <div className="mx-auto mt-10 max-w-4xl">
              {serverDown && <p role="alert" className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm">The RevoPix server is not reachable. <button className="underline" onClick={loadConfig}>Try again</button></p>}
              <Uploader config={config} upload={upload} progress={progress} error={error} generating={submitting}
                onFile={onFile} onError={setError} onRemove={reset} onGenerate={generateSelected}
                onEdit={() => upload && setEditing({ imageId: upload.id, title: 'original' })} />
            </div>
          </div>
        </div>

        <section id="studio" className="wrap py-10">
          <h2 className="h2 mb-5">Studio</h2>
          {studioError && <p role="alert" className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{studioError}</p>}
          {config ? (
            <Studio config={config} value={settings} onChange={patch} referenceName={reference?.name ?? null} onReference={onReference}
              onGenerate={generateSelected} canGenerate={!blocked && !submitting} blockedReason={blocked} />
          ) : <p className="text-mist">{serverDown ? 'Waiting for the server.' : 'Loading studio…'}</p>}

          <div id="results" className="mt-10 scroll-mt-20">
            {jobs.length > 0 && (
              <Gallery jobs={jobs} format={format} selected={selected} onFormat={setFormat}
                onSelect={(j) => setSelected(j.id === selected ? null : j.id)}
                onPreview={(j) => { setStrength(j.resultId === j.rawId ? 0 : 1); setModal({ kind: 'preview', jobId: j.id }) }}
                onCompare={(j) => setModal({ kind: 'compare', jobId: j.id })}
                onEdit={(j) => j.resultId && setEditing({ imageId: j.resultId, title: j.name })}
                onRegenerate={(j) => request([j.design], j.id)} />
            )}
          </div>
        </section>

        <Showcase config={config} onPick={(id) => {
          if (!settings.designs.includes(id) && config && settings.designs.length < config.maxVariations) patch({ designs: [...settings.designs, id] })
          scrollTo('studio')
        }} />
        <HowItWorks ttl={ttl} />
        <Categories config={config} />

        <section id="before-after" className="wrap py-14">
          <h2 className="h2">Before and after</h2>
          <p className="mb-6 mt-2 max-w-2xl text-sm text-mist">This gallery shows your own photos and results from this visit. We don't show staged or invented examples.</p>
          {upload && results.length ? (
            <div className="grid items-start gap-4 md:grid-cols-2">{results.slice(0, 4).map((j) => <Compare key={j.id} before={upload.id} after={j.resultId!} label={j.name} />)}</div>
          ) : <div className="card p-8 text-center text-sm text-mist">Your comparisons will appear here after your first design. <a className="text-violet underline" href="#upload">Upload a photo</a></div>}
        </section>

        <Features />
        <Faq ttl={ttl} />
      </main>

      <footer className="border-t border-line py-8">
        <div className="wrap flex flex-col items-center justify-between gap-3 text-sm text-mist sm:flex-row">
          {logo}<span>Reimagine Every Pixel.</span>
          <button className="cursor-pointer underline" onClick={() => setModal({ kind: 'privacy' })}>Privacy policy</button>
        </div>
      </footer>

      {pick?.resultId && !editing && !modal && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-violet bg-panel p-3">
          <div className="wrap flex items-center gap-3">
            <img src={api.fileUrl(pick.resultId)} alt="" className="h-11 w-11 rounded-lg object-cover" />
            <span className="mr-auto min-w-0 truncate text-sm">Your pick: {pick.name}</span>
            <button className="btn btn-sm" onClick={() => setEditing({ imageId: pick.resultId!, title: pick.name })}><Pencil size={14} /> Edit</button>
            <a className="btn btn-sm btn-primary" href={api.downloadUrl(pick.resultId, format)} download><Download size={14} /> Download</a>
          </div>
        </div>
      )}

      {modal?.kind === 'privacy' && <Modal title="Privacy policy" onClose={() => setModal(null)}><Privacy ttl={ttl} /></Modal>}
      {modal && modal.kind !== 'privacy' && modalJob?.resultId && upload && (
        <Modal title={modalJob.name} onClose={() => setModal(null)}>
          {modal.kind === 'compare'
            ? <Compare before={upload.id} after={modalJob.resultId} label={modalJob.name} />
            : <img src={api.fileUrl(modalJob.resultId)} alt={modalJob.name} className="mx-auto max-h-[65vh] rounded-xl" />}
          {config?.faceDetection && modalJob.design !== 'edited' && upload.faces !== 0 && (
            <label className="mx-auto mt-3 block max-w-md text-xs text-mist">Original face blend: {Math.round(strength * 100)}%
              <input type="range" min={0} max={1} step={0.05} value={strength} onChange={(e) => setStrength(+e.target.value)}
                onPointerUp={(e) => applyStrength(modalJob.id, +e.currentTarget.value)} onKeyUp={(e) => applyStrength(modalJob.id, +e.currentTarget.value)} />
              {modalJob.faceNote && <span className="block text-amber-200">{modalJob.faceNote}</span>}
            </label>
          )}
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button className="btn btn-sm" onClick={() => setModal({ kind: modal.kind === 'compare' ? 'preview' : 'compare', jobId: modalJob.id })}>{modal.kind === 'compare' ? 'Result only' : 'Compare with original'}</button>
            {(['jpg', 'jpeg', 'png'] as const).map((f) => <a key={f} className="btn btn-sm uppercase" href={api.downloadUrl(modalJob.resultId!, f)} download><Download size={14} /> {f}</a>)}
          </div>
        </Modal>
      )}

      {editing && upload && config && (
        <Editor imageId={editing.imageId} originalId={upload.id} title={editing.title} backgroundTools={config.backgroundTools}
          onSave={saveEdit} onClose={() => { setEditing(null); scrollTo('results') }} />
      )}
      {pick && <div className="h-20" />}
    </div>
  )

  function applyStrength(jobId: string, value: number) {
    api.adjustFace(jobId, value)
      .then((fresh) => setJobs((list) => list.map((j) => (j.id === jobId ? fresh : j))))
      .catch((e) => setStudioError(e.message))
  }
}
