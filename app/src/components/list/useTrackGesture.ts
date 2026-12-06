import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { queueGestureAxis, queueSwipeAction } from '../../nowplaying/queueGesture'

interface TrackGestureOptions {
  enabled: boolean
  onHold?: () => void
  onRemove?: () => void
  onLike?: () => void
  exclude?: string
}

export function useTrackGesture({ enabled, onHold, onRemove, onLike, exclude }: TrackGestureOptions) {
  const [dx, setDx] = useState(0)
  const [swiping, setSwiping] = useState(false)
  const gesture = useRef<{ id: number; x: number; y: number; axis: 'x' | 'y' | null; dx: number; held: boolean; timer: number; onHold?: () => void; onRemove?: () => void; onLike?: () => void } | null>(null)
  const suppressClick = useRef(false)

  useEffect(() => () => {
    if (gesture.current) window.clearTimeout(gesture.current.timer)
  }, [])

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!enabled || e.pointerType === 'mouse' || !e.isPrimary || (exclude && (e.target as Element).closest(exclude))) return
    suppressClick.current = false
    const g = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null as 'x' | 'y' | null, dx: 0, held: false, timer: 0, onHold, onRemove, onLike }
    if (g.onHold) {
      g.timer = window.setTimeout(() => {
        g.held = true
        suppressClick.current = true
        g.onHold?.()
      }, 500)
    }
    gesture.current = g
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId || g.held) return
    const x = e.clientX - g.x
    if (!g.axis) {
      g.axis = queueGestureAxis(x, e.clientY - g.y)
      if (!g.axis) return
      window.clearTimeout(g.timer)
      if (g.axis === 'x') {
        e.currentTarget.setPointerCapture(e.pointerId)
        setSwiping(true)
      }
    }
    if (g.axis !== 'x') return
    g.dx = Math.max(g.onRemove ? -170 : 0, Math.min(g.onLike ? 170 : 0, x))
    setDx(g.dx)
  }
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    window.clearTimeout(g.timer)
    gesture.current = null
    setSwiping(false)
    setDx(0)
    if (g.axis !== 'x') return
    suppressClick.current = true
    if (e.type !== 'pointerup') return
    const action = queueSwipeAction(g.dx, !!g.onRemove, !!g.onLike)
    if (action === 'remove') g.onRemove?.()
    if (action === 'like') g.onLike?.()
  }
  const clickCapture = (e: MouseEvent<HTMLDivElement>) => {
    if (!suppressClick.current) return
    suppressClick.current = false
    e.preventDefault()
    e.stopPropagation()
  }
  return { dx, swiping, down, move, end, clickCapture }
}
