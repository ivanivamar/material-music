/** Is the upload popup open? Its button, the files dropped on the app and Library health open it. */
import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()
const set = (v: boolean) => {
  if (open === v) return
  open = v
  listeners.forEach((l) => l())
}
export const uploadUi = {
  open: () => open,
  show: () => set(true),
  hide: () => set(false),
  toggle: () => set(!open),
}
export const useUploadOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    uploadUi.open,
    uploadUi.open,
  )
