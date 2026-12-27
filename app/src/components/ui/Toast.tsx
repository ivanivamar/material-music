/**
 * Toasts — bottom centre of the main area (Android: above the mini-player).
 * Enter: opacity + 20px rise, 0.6s default ease. Leave: 0.35s ease. Last 4–5s.
 * At most one action (Undo, View, Play, Retry).
 * Dismiss: swipe left on touch; close (×) button on hover/fine-pointer devices.
 *
 *   const toast = useToast()
 *   toast.show({ icon: 'check', text: 'Tsunami Sea is stored offline.', meta: '74 MB · OPUS 160', action: { label: 'Undo', onClick } })
 */
import { px } from '../../design/scale'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { useIsPhone } from '../../state/viewport'
import { gsap } from '../../lib/gsap'
import { drag as dragTo, grab, release, Velocity } from '../../lib/drag'

export interface ToastInput {
  text: ReactNode
  icon?: IconName
  /** grey icon (e.g. removed / x) */
  mutedIcon?: boolean
  meta?: ReactNode
  action?: { label: string; onClick: () => void }
  tone?: 'default' | 'danger' | 'dj' | 'like'
  /** 0..1 — thin glowing line along the bottom (uploads) */
  progress?: number
  /** ms; default 4500. 0 = stays until dismissed/updated */
  duration?: number
}

interface ToastItem extends ToastInput {
  id: number
  leaving: boolean
}

interface ToastApi {
  show: (t: ToastInput) => number
  update: (id: number, t: Partial<ToastInput>) => void
  dismiss: (id: number) => void
}

const Ctx = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const api = useContext(Ctx)
  if (!api) throw new Error('useToast must be used inside <ToastProvider>')
  return api
}

const MAX = 3
const LEAVE_MS = 350
/** px of leftward travel (or a quick flick) that dismisses */
const SWIPE_DISMISS_PX = 80
const SWIPE_FLICK_V = 0.5 // px/ms
/** after a cancelled swipe, the toast gets this long again */
const REARM_MS = 3000

export function ToastProvider({
  children,
  fixed = true,
  bottom,
  className,
}: {
  children: ReactNode
  fixed?: boolean
  bottom?: number
  /** extra class on the toast stack, e.g. to centre it over the shell's main area */
  className?: string
}) {
  const [items, setItems] = useState<ToastItem[]>([])
  const phone = useIsPhone()
  const seq = useRef(0)
  const timers = useRef(new Map<number, number>())

  const remove = useCallback((id: number) => {
    setItems((xs) => xs.filter((x) => x.id !== id))
  }, [])

  const dismiss = useCallback(
    (id: number) => {
      const t = timers.current.get(id)
      if (t) window.clearTimeout(t)
      timers.current.delete(id)
      setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
      window.setTimeout(() => remove(id), LEAVE_MS)
    },
    [remove],
  )

  const arm = useCallback(
    (id: number, duration: number) => {
      const old = timers.current.get(id)
      if (old) window.clearTimeout(old)
      if (duration > 0) timers.current.set(id, window.setTimeout(() => dismiss(id), duration))
    },
    [dismiss],
  )

  const show = useCallback(
    (t: ToastInput) => {
      const id = ++seq.current
      setItems((xs) => {
        // on the phone one shows at a time: a new one replaces the passing ones; those that stay wait under it
        const next = [...(phone ? xs.filter((x) => x.duration === 0) : xs), { ...t, id, leaving: false }]
        // drop the oldest beyond MAX (immediately — they're replaced)
        return next.slice(-MAX)
      })
      arm(id, t.duration ?? 4500)
      return id
    },
    [arm, phone],
  )

  const update = useCallback(
    (id: number, t: Partial<ToastInput>) => {
      setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...t } : x)))
      if (t.duration !== undefined) arm(id, t.duration)
    },
    [arm],
  )

  const api = useMemo(() => ({ show, update, dismiss }), [show, update, dismiss])

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className={`mm-toasts ${fixed ? 'is-fixed' : ''} ${className ?? ''}`} style={bottom != null ? { bottom } : undefined} role="status" aria-live="polite">
        {items.map((t) => (
          <ToastView
            key={t.id}
            t={t}
            onDismiss={() => dismiss(t.id)}
            onHold={() => {
              const tm = timers.current.get(t.id)
              if (tm) window.clearTimeout(tm)
              timers.current.delete(t.id)
            }}
            onRelease={() => {
              if ((t.duration ?? 4500) > 0) arm(t.id, REARM_MS)
            }}
          />
        ))}
      </div>
    </Ctx.Provider>
  )
}

function ToastView({
  t,
  onDismiss,
  onHold,
  onRelease,
}: {
  t: ToastItem
  onDismiss: () => void
  /** a swipe started — pause auto-dismiss */
  onHold: () => void
  /** swipe cancelled — resume auto-dismiss */
  onRelease: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; t: number; dx: number; from: number; active: boolean } | null>(null)
  const [swiped, setSwiped] = useState(false)

  const vel = useRef(new Velocity())
  /** follow the finger (lib/drag.ts: GSAP owns the transform); fades a little as it goes left */
  const setX = (dx: number) => {
    const el = ref.current
    if (!el) return
    dragTo(el, dx, 'x')
    gsap.set(el, { opacity: dx < 0 ? Math.max(0.2, 1 + dx / 260) : 1 })
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || t.leaving || swiped) return
    if ((e.target as HTMLElement).closest('button')) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, from: 0, active: false }
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = px(e.clientX - d.x)
    const dy = e.clientY - d.y
    if (!d.active) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      // vertical intent → let it go
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.current = null
        return
      }
      d.active = true
      const el = ref.current
      if (el) {
        el.setPointerCapture(e.pointerId)
        // the enter animation's fill would otherwise override an inline transform
        el.style.animation = 'none'
        // caught while springing back: carry on from where it is
        d.from = grab(el, 'x')
      }
      vel.current.reset(e.clientX, e.timeStamp)
      onHold()
    }
    vel.current.add(e.clientX, e.timeStamp)
    // leftward follows the finger; rightward gets heavy resistance
    const x = d.from + dx
    d.dx = x < 0 ? x : x * 0.2
    setX(d.dx)
  }

  const end = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.active) return
    const v = vel.current.value(e.timeStamp)
    const el = ref.current
    if (!cancelled && (d.dx < -SWIPE_DISMISS_PX || (d.dx < -24 && v < -SWIPE_FLICK_V))) {
      const w = el?.offsetWidth ?? 320
      setSwiped(true)
      if (el) {
        // off to the left at the finger's speed, fading out on the way
        const time = release(el, -(w + 40), { axis: 'x', velocity: v, max: 0.3 })
        gsap.to(el, { opacity: 0, duration: time, ease: 'power1.out' })
      }
      onDismiss()
    } else {
      if (el) {
        release(el, 0, { axis: 'x', velocity: v, clear: true })
        gsap.to(el, { opacity: 1, duration: 0.22, onComplete: () => void gsap.set(el, { clearProps: 'opacity' }) })
      }
      onRelease()
    }
  }

  return (
    <div
      ref={ref}
      className={['pop snack', t.leaving && 'is-leaving', swiped && 'is-swiped'].filter(Boolean).join(' ')}
      style={{ pointerEvents: 'auto', minHeight: 56, padding: '0 12px 0 24px', borderRadius: 28, background: 'var(--ink)', color: 'var(--bg)', fontSize: 16, display: 'flex', alignItems: 'center', gap: 12, touchAction: 'pan-y' }}
      role={t.tone === 'danger' ? 'alert' : 'status'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
    >
      <span className="snx">{t.text}</span>
      {t.action && (
        <button
          type="button"
          className="ib2"
          style={{ height: 40, padding: '0 16px', borderRadius: 20, background: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
          onClick={() => {
            t.action!.onClick()
            onDismiss()
          }}
        >
          {t.action.label}
        </button>
      )}
      {t.duration === 0 && (
        <button type="button" className="ib2" aria-label="Dismiss" title="Dismiss" style={{ width: 40, height: 40, padding: 0, borderRadius: 20, background: 'none', display: 'grid', placeItems: 'center', fontSize: 20 }} onClick={onDismiss}>
          <Icon name="close" />
        </button>
      )}
    </div>
  )
}
