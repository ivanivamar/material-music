/**
 * The phone player growing out of the mini player and back into it, along the design's path.
 * `t` runs from 0 (the mini player) to 1 (full). Every part gets its own animation of transform / opacity, which the
 * graphics chip plays; the end at 0 is measured on the mini player itself, so the cover lands exactly on its cover.
 *
 * Its growing edge is two boxes that cut what is outside them: .fpz (bottom edge and sides) and, in it, .fpy (top edge).
 * .fpi, the player itself, moves the other way and so stands still. Their rounded corners never change: at the end they
 * are pushed OVER px off the screen. Nothing changes hands when the movement ends, or the phone would draw it all again.
 */
import { still } from './fx'

type Pose = (t: number) => Keyframe
interface Part {
  el: Element
  pseudo?: string
  pose: Pose
  /** where the pose bends (a clamp starts or ends) */
  bends?: number[]
}
interface Run {
  s: HTMLElement
  from: number
  to: number
  anims: Animation[]
}

const MS = 460
const EASE = 'cubic-bezier(.3,.9,.25,1)'
const clamp = (v: number) => Math.max(0, Math.min(1, v))
let run: Run | null = null

/** the corners' radius, in the stylesheet too */
const OVER = 34
/** below this the player's own surface fades into the mini player */
const MEET = 0.14

function parts(s: HTMLElement): Part[] {
  const app = s.parentElement!
  const w = s.querySelector<HTMLElement>('.fpw')
  const mini = app.querySelector<HTMLElement>('.pmini')
  if (!w || !mini) return []
  const A = app.getBoundingClientRect()
  const M = mini.getBoundingClientRect()
  const C = (mini.querySelector('.np-c, .djm') ?? mini).getBoundingClientRect()
  const c = w.offsetWidth
  const top = M.top - A.top
  const left = M.left - A.left
  const right = A.right - M.right
  const bottom = A.bottom - M.bottom
  const dx = C.left + C.width / 2 - A.left - (w.offsetLeft + c / 2)
  const dy = C.top + C.height / 2 - A.top - (w.offsetTop + c / 2)
  const s0 = C.width / c
  const light = !!s.closest('.light')
  const one = (q: string) => s.querySelector(q)
  const [z, y, i] = ['.fpz', '.fpy', '.fpi'].map(one)
  if (!z || !y || !i) return []
  const over = (t: number) => clamp((t - 0.75) * 4) * OVER
  const wide = (t: number) => 1 - ((left + right) / A.width) * (1 - t)
  const side = (t: number) => ((left - right) / 2) * (1 - t)
  const list: Part[] = [
    { el: z, bends: [0.75], pose: (t) => ({ transform: `translate(${side(t)}px, ${over(t) - bottom * (1 - t)}px) scaleX(${wide(t)})` }) },
    { el: y, bends: [0.75], pose: (t) => ({ transform: `translateY(${(top + bottom) * (1 - t) - 2 * over(t)}px)` }) },
    { el: i, bends: [0.75], pose: (t) => ({ transform: `translate(${-side(t) / wide(t)}px, ${over(t) - top * (1 - t)}px) scaleX(${1 / wide(t)})` }) },
    { el: w, pose: (t) => ({ transform: `translate(${dx * (1 - t)}px, ${dy * (1 - t)}px) scale(${s0 + t * (1 - s0)})` }) },
  ]
  const bg = one('.fpbg')
  if (bg) list.push({ el: bg, bends: [MEET], pose: (t) => ({ opacity: clamp(t / MEET) }) }, { el: bg, pseudo: '::before', bends: [0.4], pose: (t) => ({ opacity: clamp(1 - t * 2.5) }) })
  const aura = one('.fpbg > .aura')
  if (aura) list.push({ el: aura, pose: (t) => ({ opacity: t * (light ? 0.3 : 0.42) }) })
  const glow = one('.fpbg > .glow')
  if (glow) list.push({ el: glow, pose: (t) => ({ opacity: t * 0.6 }) })
  s.querySelectorAll('.fpv').forEach((el) => list.push({ el, bends: [0.25, 0.7045], pose: (t) => ({ opacity: clamp((t - 0.25) * 2.2), transform: `translateY(${40 * (1 - t)}px)` }) }))
  const round: Pose = (t) => ({ borderRadius: `${32 + (1 - t) * (c / 2 - 32)}px` })
  s.querySelectorAll('.fps').forEach((el) => {
    if (!el.classList.contains('cur')) return list.push({ el, bends: [0.55, 0.9346], pose: (t) => ({ opacity: clamp((t - 0.55) * 2.6) }) })
    list.push({ el, pseudo: '::before', pose: (t) => ({ opacity: t * 0.6 }) })
    if (el.firstElementChild) list.push({ el: el.firstElementChild, pose: round })
  })
  const orb = one('.fpo.orb')
  if (orb) list.push({ el: orb, pose: round })
  return list
}

function start(s: HTMLElement, from: number, to: number, opts: KeyframeAnimationOptions): Run {
  s.classList.add('mv')
  s.parentElement?.classList.add('fpmv')
  const anims = parts(s).map(({ el, pseudo, pose, bends = [] }) => {
    const at = [from, ...bends.filter((b) => (b - from) * (b - to) < 0).sort((a, b) => (to > from ? a - b : b - a)), to]
    return el.animate(
      at.map((t) => ({ ...pose(t), offset: to === from ? undefined : (t - from) / (to - from) })),
      { ...opts, fill: 'both', pseudoElement: pseudo },
    )
  })
  return { s, from, to, anims }
}

/** Where it is now. */
function now(open: boolean): number {
  const p = run?.anims[0]?.effect?.getComputedTiming().progress
  return run && p != null ? run.from + (run.to - run.from) * p : open ? 1 : 0
}

function end() {
  if (!run) return
  const r = run
  run = null
  r.s.classList.remove('mv', 'held')
  r.s.parentElement?.classList.remove('fpmv')
  r.anims.forEach((a) => a.cancel())
}

/** The finger has it: put it at `t`. */
export function holdFull(s: HTMLElement, t: number) {
  if (!s.classList.contains('held') || run?.s !== s) {
    const old = run
    run = start(s, 0, 1, { duration: 1000, easing: 'linear' })
    run.anims.forEach((a) => a.pause())
    old?.anims.forEach((a) => a.cancel())
    s.classList.add('held')
  }
  run!.anims.forEach((a) => (a.currentTime = clamp(t) * 1000))
}

/** Let it go to open or closed from wherever it is. `was`: what it was before, when it stood still. */
export function settleFull(s: HTMLElement, open: boolean, was: boolean) {
  const from = now(was)
  const to = open ? 1 : 0
  if (still() || from === to) return end()
  const old = run
  const r = (run = start(s, from, to, { duration: MS, easing: EASE }))
  s.classList.remove('held')
  old?.anims.forEach((a) => a.cancel())
  const last = r.anims[0]
  if (!last) return end()
  last.onfinish = () => run === r && end()
}

/** The player is gone (nothing plays): forget its animations. */
export const dropFull = end
