import { Briefcase, Building2, Camera, Clapperboard, Download, Gem, Heart, Layers, Lightbulb, Moon, Mountain, Palette, Share2, ShieldCheck, Shirt, SlidersHorizontal, Sparkles, Sun, Trees, Type, Upload, UserCheck, Wand2 } from 'lucide-react'
import type { Config } from '../lib/api'

const LOOK: Record<string, [typeof Camera, string]> = {
  dslr: [Camera, 'from-slate-600 to-slate-900'], cinematic: [Clapperboard, 'from-teal-700 to-orange-900'],
  luxury: [Gem, 'from-amber-700 to-stone-900'], studio: [Lightbulb, 'from-zinc-500 to-zinc-900'],
  fashion: [Shirt, 'from-fuchsia-700 to-violet-950'], outdoor: [Mountain, 'from-sky-600 to-emerald-900'],
  nature: [Trees, 'from-green-600 to-green-950'], city: [Building2, 'from-blue-600 to-indigo-950'],
  business: [Briefcase, 'from-blue-800 to-slate-950'], wedding: [Heart, 'from-rose-400 to-rose-950'],
  artistic: [Palette, 'from-purple-600 to-pink-900'], social: [Share2, 'from-violet-500 to-blue-700'],
  golden: [Sun, 'from-amber-500 to-red-900'], night: [Moon, 'from-indigo-700 to-black'],
}

const Heading = ({ title, sub }: { title: string; sub: string }) => (
  <div className="mb-6"><h2 className="h2">{title}</h2><p className="mt-2 max-w-2xl text-sm text-mist">{sub}</p></div>
)

export function Showcase({ config, onPick }: { config: Config | null; onPick: (id: string) => void }) {
  return (
    <section id="designs" className="wrap py-14">
      <Heading title="AI design showcase" sub="Pick a concept to add it to your next generation. These tiles are colour keys, not sample results." />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(config?.designs ?? []).map((d) => {
          const [Icon, tone] = LOOK[d.id] ?? [Sparkles, 'from-violet-600 to-blue-900']
          return (
            <li key={d.id}>
              <button onClick={() => onPick(d.id)} className={`flex aspect-[4/5] w-full cursor-pointer flex-col justify-between rounded-2xl bg-linear-to-br ${tone} p-3 text-left transition hover:-translate-y-1`}>
                <Icon size={26} />
                <span><span className="block font-display text-sm font-semibold">{d.name}</span><span className="block text-xs text-white/75">{d.description}</span></span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function HowItWorks({ ttl }: { ttl: number }) {
  const steps = [
    [Upload, 'Upload', 'Choose a photo from your gallery or computer. It is checked and stored privately for a short time.'],
    [Wand2, 'Design', 'Pick concepts, fine-tune background, clothing, light and colour, or describe your own.'],
    [SlidersHorizontal, 'Refine', 'Compare with the original, adjust the face blend and finish in the editor.'],
    [Download, 'Download', `Save as JPG or PNG with no watermark. Server copies are deleted after ${ttl} minutes.`],
  ] as const
  return (
    <section id="how" className="wrap py-14">
      <Heading title="How it works" sub="Four steps, no account." />
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([Icon, title, text], i) => (
          <li key={title} className="card p-5"><div className="mb-3 flex items-center justify-between"><Icon className="text-violet" /><span className="font-display text-mist">{i + 1}</span></div><h3 className="font-display font-semibold">{title}</h3><p className="mt-1 text-sm text-mist">{text}</p></li>
        ))}
      </ol>
    </section>
  )
}

export function Categories({ config }: { config: Config | null }) {
  return (
    <section id="categories" className="wrap py-14">
      <Heading title="Design categories" sub="Mix any of these with a concept, or leave them to the design." />
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {Object.entries(config?.modifiers ?? {}).map(([key, g]) => (
          <div key={key} className="card p-5">
            <h3 className="font-display font-semibold">{g.label}</h3>
            <p className="mt-2 flex flex-wrap gap-1.5">{g.options.map((o) => <span key={o.id} className="rounded-full border border-line px-2.5 py-1 text-xs text-mist">{o.name}</span>)}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export function Features() {
  const items = [
    [UserCheck, 'Face-first', 'Original-face blending, a reference crop and a similarity estimate.'],
    [Sparkles, 'Real model output', 'Every design comes from the connected AI model. Nothing is faked.'],
    [Type, 'Describe anything', 'Plain-language instructions with style references where the model allows.'],
    [Layers, 'Built-in editor', 'Crop, tone, colour grade, background, text and stickers, with undo.'],
    [ShieldCheck, 'Private by default', 'No accounts, location data stripped, automatic deletion.'],
    [Download, 'Free to use', 'No signup, credits, ads, paywall or watermark.'],
  ] as const
  return (
    <section id="features" className="wrap py-14">
      <Heading title="Features" sub="Built to stay simple." />
      <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([Icon, t, d]) => <li key={t} className="flex gap-3"><Icon className="mt-0.5 shrink-0 text-volt" size={22} /><div><h3 className="font-medium">{t}</h3><p className="text-sm text-mist">{d}</p></div></li>)}
      </ul>
    </section>
  )
}

export function Faq({ ttl }: { ttl: number }) {
  const qa = [
    ['Is it really free?', 'There are no accounts, payments, credits or ads. AI generation does need real computing power, so a server may queue requests, limit how many one network can make per hour, or be unavailable.'],
    ['Will my face stay exactly the same?', 'No AI can promise that. Strict mode asks the model to keep your face and pose, and RevoPix can blend your original face back when the pose matches. Always compare before you use a result.'],
    ['Where do my photos go?', `They are stored on this server for up to ${ttl} minutes and deleted when you remove them. If the server uses an external AI provider, the photo is also sent to that provider, and their terms apply. The studio tells you which.`],
    ['Why did a design fail?', 'The model may be busy, out of quota, or may have declined the request. Use Retry, or choose a different design.'],
    ['Do I need the AI to edit a photo?', 'No. The manual editor works on your own photo even when no AI model is connected.'],
    ['Which photos work best?', 'A sharp, well-lit photo where the face is clearly visible and not turned far to the side.'],
  ]
  return (
    <section id="faq" className="wrap py-14">
      <h2 className="h2 mb-6">FAQ</h2>
      <div className="space-y-2">
        {qa.map(([q, a]) => <details key={q} className="card p-4"><summary className="cursor-pointer font-medium">{q}</summary><p className="mt-2 text-sm text-mist">{a}</p></details>)}
      </div>
    </section>
  )
}

export function Privacy({ ttl }: { ttl: number }) {
  return (
    <div className="space-y-3 text-sm text-mist">
      <p><b className="text-white">What we process.</b> The photo you upload, any reference image, your instructions, and the images made from them. No account or name is collected.</p>
      <p><b className="text-white">Storage and deletion.</b> Files are kept in a private temporary folder under random identifiers, for at most {ttl} minutes from upload. Removing or replacing a photo, or closing the page, asks the server to delete them at once. They are also wiped when the server restarts.</p>
      <p><b className="text-white">Metadata.</b> Location and camera metadata are removed on upload.</p>
      <p><b className="text-white">Training.</b> RevoPix does not use your photos to train any model. External AI providers process photos under their own terms; some free tiers may use submitted data, so check the terms of the provider shown in the studio.</p>
      <p><b className="text-white">Logs and limits.</b> Your network address is held in memory for up to an hour to apply fair-use limits. The web host may keep standard access logs.</p>
      <p><b className="text-white">Your responsibility.</b> Only upload photos you have the right to edit, and do not use results to mislead or harm the people in them.</p>
    </div>
  )
}
