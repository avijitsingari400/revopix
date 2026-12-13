import { useCallback, useState } from 'react'

interface State<T> { past: T[]; present: T; future: T[]; base: T | null }

/** `live` changes (slider drags) become one undo step when `commit` is called. */
export function useHistory<T>(initial: () => T) {
  const [s, set] = useState<State<T>>(() => ({ past: [], present: initial(), future: [], base: null }))
  const live = useCallback((fn: (d: T) => T) => set((p) => ({ ...p, base: p.base ?? p.present, present: fn(p.present) })), [])
  const commit = useCallback(() => set((p) => (p.base === null ? p : { past: [...p.past.slice(-60), p.base], present: p.present, future: [], base: null })), [])
  const push = useCallback((fn: (d: T) => T) => set((p) => ({ past: [...p.past.slice(-60), p.base ?? p.present], present: fn(p.present), future: [], base: null })), [])
  const undo = useCallback(() => set((p) => {
    if (p.base !== null) return { ...p, present: p.base, base: null }
    if (!p.past.length) return p
    return { past: p.past.slice(0, -1), present: p.past[p.past.length - 1], future: [p.present, ...p.future], base: null }
  }), [])
  const redo = useCallback(() => set((p) => (p.future.length ? { past: [...p.past, p.present], present: p.future[0], future: p.future.slice(1), base: null } : p)), [])
  return { doc: s.present, live, commit, push, undo, redo, canUndo: s.past.length > 0 || s.base !== null, canRedo: s.future.length > 0 }
}
