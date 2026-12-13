const BASE = import.meta.env.VITE_API_BASE ?? ''

export interface Option { id: string; name: string }
export interface Config {
  providers: { id: string; label: string; references: boolean; negativePrompt: boolean; privacyNote: string }[]
  maxUploadMb: number
  maxVariations: number
  fileTtlMinutes: number
  faceDetection: boolean
  faceSimilarity: boolean
  backgroundTools: boolean
  designs: { id: string; name: string; category: string; description: string }[]
  modifiers: Record<string, { label: string; custom: boolean; options: Option[] }>
}
export interface Upload { id: string; width: number; height: number; format: string; bytes: number; faces: number | null; name: string }
export interface Job {
  id: string; design: string; name: string; status: 'queued' | 'running' | 'done' | 'error'
  progress: number | null; error: string; retryable: boolean
  resultId: string | null; rawId: string | null; similarity: number | null; faceNote: string
}
export interface GenerateBody {
  imageId: string; designs: string[]; provider?: string; modifiers: Record<string, string>
  prompt: string; negativePrompt: string; preservation: 'strict' | 'balanced' | 'creative'
  restoreFace: boolean; faceReference: boolean; referenceId: string | null; keepResolution: boolean
}

export const fileUrl = (id: string) => `${BASE}/api/files/${id}`
export const downloadUrl = (id: string, format: string) => `${BASE}/api/files/${id}/download?format=${format}`
export const maskUrl = (id: string) => `${BASE}/api/files/${id}/mask`

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, init)
  } catch {
    throw new Error('Cannot reach the RevoPix server. Check your connection and try again.')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(typeof body?.detail === 'string' ? body.detail : `The server returned an error (${res.status}).`)
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

const json = (body: unknown): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

export const getConfig = () => call<Config>('/api/config')
export const generate = (body: GenerateBody) => call<{ jobs: Job[] }>('/api/generate', json(body))
export const getJobs = (ids: string[]) => call<{ jobs: Job[] }>(`/api/jobs?ids=${ids.join(',')}`)
export const adjustFace = (jobId: string, strength: number) => call<Job>(`/api/jobs/${jobId}/face`, json({ strength }))
export const deleteUpload = (id: string) => call<void>(`/api/uploads/${id}`, { method: 'DELETE' })
export const beaconDelete = (id: string) => navigator.sendBeacon(`${BASE}/api/uploads/${id}/delete`)

/** XHR rather than fetch so upload progress is real. */
export function uploadImage(file: Blob, name: string, onProgress: (p: number) => void, session?: string) {
  return new Promise<Upload>((resolve, reject) => {
    const form = new FormData()
    form.append('file', file, name)
    if (session) form.append('session', session)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${BASE}/api/uploads`)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'))
    xhr.onload = () => {
      let body: any = null
      try { body = JSON.parse(xhr.responseText) } catch { /* not JSON */ }
      if (xhr.status === 200 && body) resolve({ ...body, name })
      else reject(new Error(body?.detail ?? `Upload failed (${xhr.status}).`))
    }
    xhr.send(form)
  })
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}
