/** The DJ's voice as light: writes --v1…--v5 on the app root while it talks (bars, the blue glow). */
import { useEffect, type RefObject } from 'react'
import { onFrame, introLevel } from '../dj/live'
import { isIntroId, playerStore, usePlayer } from '../state/player'
import { still } from './fx'

export function useVoice(root: RefObject<HTMLElement | null>) {
  const p = usePlayer()
  const id = p.index >= 0 ? p.queue[p.index] : null
  const intro = isIntroId(id)
  useEffect(() => {
    const el = root.current
    if (!intro || !el || !id) return
    let v = [0, 0, 0, 0, 0]
    const off = onFrame(() => {
      const t = performance.now() / 1000
      const lv = playerStore.get().playing ? introLevel(id) : 0
      v = v.map((x, i) => {
        const to = lv < 0.03 ? 0.06 : still() ? 0.5 : Math.min(1, (0.12 + 0.88 * Math.abs(Math.sin(t * (3.1 + (i + 1) * 0.83) + (i + 1) * 1.7))) * (0.35 + 0.9 * lv))
        return x + (to - x) * (to > x ? 0.45 : 0.22)
      })
      v.forEach((x, i) => el.style.setProperty(`--v${i + 1}`, x.toFixed(3)))
    })
    return () => {
      off()
      for (let i = 1; i <= 5; i++) el.style.setProperty(`--v${i}`, '0.06')
    }
  }, [intro, id, root])
}
