import { ImagePlus, Wand2, X } from 'lucide-react'
import type { Config } from '../lib/api'

export interface Settings {
  designs: string[]
  provider: string
  modifiers: Record<string, string>
  prompt: string
  negativePrompt: string
  preservation: 'strict' | 'balanced' | 'creative'
  restoreFace: boolean
  faceReference: boolean
  keepResolution: boolean
}

const SUGGESTIONS = [
  'Replace the background with a modern city, use cinematic blue and purple lighting, make the clothing look professional',
  'Soft window light, cream studio backdrop, elegant knitwear',
  'Rooftop at sunset with a warm rim light and shallow depth of field',
  'Vintage 1970s film portrait with grain and muted colours',
]

const PRESERVE = {
  strict: 'Keeps face, pose and framing. Best for blending the original face back.',
  balanced: 'Keeps identity and features, allows small changes in pose.',
  creative: 'Most freedom. The face may drift.',
}

interface Props {
  config: Config
  value: Settings
  onChange: (patch: Partial<Settings>) => void
  referenceName: string | null
  onReference: (f: File | null) => void
  onGenerate: () => void
  canGenerate: boolean
  blockedReason: string
}

export default function Studio({ config, value, onChange, referenceName, onReference, onGenerate, canGenerate, blockedReason }: Props) {
  const provider = config.providers.find((p) => p.id === value.provider) ?? config.providers[0]
  const toggle = (id: string) => {
    const has = value.designs.includes(id)
    if (!has && value.designs.length >= config.maxVariations) return
    onChange({ designs: has ? value.designs.filter((d) => d !== id) : [...value.designs, id] })
  }
  const check = (label: string, checked: boolean, key: 'restoreFace' | 'faceReference' | 'keepResolution', hint: string) => (
    <label className="flex cursor-pointer gap-3 text-sm">
      <input type="checkbox" className="mt-1 h-4 w-4 accent-violet" checked={checked} onChange={(e) => onChange({ [key]: e.target.checked })} />
      <span>{label}<span className="block text-xs text-mist">{hint}</span></span>
    </label>
  )

  return (
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
      <div className="card p-4 sm:p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="font-display font-semibold">1. Choose designs</h3>
          <span className="text-xs text-mist">{value.designs.length} of {config.maxVariations} max</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[...config.designs, { id: 'custom', name: 'Custom AI Design', description: 'Only your own instructions', category: '' }].map((d) => (
            <button key={d.id} aria-pressed={value.designs.includes(d.id)} onClick={() => toggle(d.id)}
              className="cursor-pointer rounded-xl border border-line p-3 text-left transition hover:border-violet/70 aria-pressed:border-violet aria-pressed:bg-violet/20">
              <span className="block text-sm font-medium">{d.name}</span>
              <span className="block text-xs text-mist">{d.description}</span>
            </button>
          ))}
        </div>

        <h3 className="mb-2 mt-6 font-display font-semibold">2. Fine-tune (optional)</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(config.modifiers).map(([key, group]) => {
            const current = value.modifiers[key] ?? ''
            const isCustom = group.custom && key in value.modifiers && !group.options.some((o) => o.id === current) && current !== ''
            return (
              <div key={key}>
                <label className="text-xs text-mist">{group.label}
                  <select className="field mt-1" value={isCustom ? '__custom' : current}
                    onChange={(e) => onChange({ modifiers: { ...value.modifiers, [key]: e.target.value === '__custom' ? ' ' : e.target.value } })}>
                    <option value="">Leave to the design</option>
                    {group.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    {group.custom && <option value="__custom">Custom…</option>}
                  </select>
                </label>
                {isCustom && <input className="field mt-1" autoFocus placeholder={`Describe the ${group.label.toLowerCase()}`} aria-label={`Custom ${group.label}`}
                  value={current.trimStart()} onChange={(e) => onChange({ modifiers: { ...value.modifiers, [key]: e.target.value || ' ' } })} />}
              </div>
            )
          })}
        </div>
      </div>

      <div className="space-y-4">
        <div className="card p-4 sm:p-5">
          <h3 className="mb-2 font-display font-semibold">Your instructions</h3>
          <textarea className="field" rows={4} maxLength={2000} value={value.prompt} aria-label="Custom instructions"
            placeholder="Describe the look you want…" onChange={(e) => onChange({ prompt: e.target.value })} />
          <div className="mt-2 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => <button key={s} className="chip max-w-full truncate" title={s} onClick={() => onChange({ prompt: s })}>{s.slice(0, 34)}…</button>)}
          </div>
          <label className="mt-3 block text-xs text-mist">Avoid (negative prompt)
            <input className="field mt-1" value={value.negativePrompt} maxLength={1000} onChange={(e) => onChange({ negativePrompt: e.target.value })} placeholder="e.g. hats, text, heavy blur" />
          </label>
          {provider && !provider.negativePrompt && <p className="mt-1 text-xs text-mist">This model has no true negative prompt, so this is added as a plain "avoid" instruction.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className={`btn btn-sm ${provider?.references ? '' : 'pointer-events-none opacity-40'}`}>
              <ImagePlus size={14} /> Style reference
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!provider?.references}
                onChange={(e) => { onReference(e.target.files?.[0] ?? null); e.target.value = '' }} />
            </label>
            {referenceName && <button className="chip max-w-40 truncate" onClick={() => onReference(null)}>{referenceName} <X size={12} className="inline" /></button>}
            <button className="btn btn-sm ml-auto" onClick={() => onChange({ prompt: '', negativePrompt: '' })}>Clear</button>
          </div>
        </div>

        <div className="card space-y-3 p-4 sm:p-5">
          <h3 className="font-display font-semibold">Face preservation</h3>
          <div className="flex gap-2">
            {(['strict', 'balanced', 'creative'] as const).map((p) => <button key={p} className="chip flex-1 capitalize" aria-pressed={value.preservation === p} onClick={() => onChange({ preservation: p })}>{p}</button>)}
          </div>
          <p className="text-xs text-mist">{PRESERVE[value.preservation]}</p>
          {config.faceDetection && check('Blend my original face back', value.restoreFace, 'restoreFace', 'Puts your real face pixels onto the result when the head pose still matches.')}
          {config.faceDetection && provider?.references && check('Send original face reference', value.faceReference, 'faceReference', 'Gives the model a close-up of your face as an extra input.')}
          {check('Keep original resolution', value.keepResolution, 'keepResolution', 'Upscales the result to your photo size. It does not add new detail.')}
          <p className="text-xs text-mist">No AI can guarantee a pixel-perfect likeness. Always compare with your original.</p>
        </div>

        <div className="card p-4">
          {config.providers.length > 1 && (
            <label className="mb-3 block text-xs text-mist">AI model
              <select className="field mt-1" value={provider?.id} onChange={(e) => onChange({ provider: e.target.value })}>
                {config.providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </label>
          )}
          <button className="btn btn-primary w-full" disabled={!canGenerate} onClick={onGenerate}>
            <Wand2 size={18} /> Generate {value.designs.length} design{value.designs.length === 1 ? '' : 's'}
          </button>
          <p className="mt-2 text-xs text-mist">{blockedReason || provider?.privacyNote}</p>
        </div>
      </div>
    </div>
  )
}
