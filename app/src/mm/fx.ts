/**
 * What a press looks like: the soft light that spreads from the finger or pointer inside a button or a card, the small
 * move of its icon (data-fx), and the light that follows the pointer over chips, cards, the sidebar and the player.
 * Installed once on the document (main.tsx); it only touches the design's own classes.
 */
import { box, px } from '../design/scale'
import { settingsStore } from '../state/settings'

export const still = () => {
  const m = settingsStore.get().motion
  return m === 'reduced' || (m !== 'full' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

export function anim(el: Element | null | undefined, frames: Keyframe[] | undefined, opts: KeyframeAnimationOptions) {
  if (el && frames && !still()) el.animate(frames, opts)
}

const there = (x: string): Keyframe[] => [{ transform: 'none' }, { transform: x, offset: 0.35 }, { transform: 'none' }]
const MOVES: Record<string, Keyframe[]> = {
  next: there('translateX(7px)'),
  prev: there('translateX(-7px)'),
  up: there('translateY(-7px)'),
  shuf: there('rotate(-14deg) scale(1.15)'),
  turn: [{ transform: 'none' }, { transform: 'rotate(360deg)' }],
  half: [{ transform: 'none' }, { transform: 'rotate(180deg)' }],
  heart: [{ transform: 'scale(.5)' }, { transform: 'scale(1.45)', offset: 0.4 }, { transform: 'none' }],
  one: [{ transform: 'none' }, { transform: 'rotate(180deg) scale(.6)', offset: 0.45 }, { transform: 'rotate(360deg)' }],
  pop: [{ transform: 'scale(.7)' }, { transform: 'none' }],
}

/** Where the pointer is on each thing that is lit under it: chips, the sidebar's rows, the player and the cards. */
function lamp(e: PointerEvent) {
  for (const s of ['.app .dock, .app .chip, .app .side .nv', '.app .card', '.app .ringw']) {
    const b = (e.target as Element).closest?.<HTMLElement>(s)
    if (!b) continue
    const r = box(b)
    b.style.setProperty('--hx', `${px(e.clientX) - r.left}px`)
    b.style.setProperty('--hy', `${px(e.clientY) - r.top}px`)
  }
}

/** The ripple of every button and card: a soft circle that grows from the press until it covers the whole surface, then fades. */
const RIPPLE: Keyframe[] = [
  { transform: 'translate(-50%,-50%) scale(.05)', opacity: 1 },
  { transform: 'translate(-50%,-50%) scale(1)', opacity: 0.8, offset: 0.6 },
  { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 },
]
const RIPPLE_TIME = { duration: 750, easing: 'cubic-bezier(.2,.7,.3,1)' }

/** Sets where it starts and how big it gets, on the element that draws it. */
function aim(el: HTMLElement, surface: Element, clientX: number, clientY: number) {
  const r = box(surface)
  // a cover at the side of Discovery's row is drawn smaller than it is
  const k = (surface as HTMLElement).offsetWidth / r.width || 1
  // a press on the words under a cover starts at the cover's edge
  const x = Math.min(r.width, Math.max(0, px(clientX) - r.left)) * k
  const y = Math.min(r.height, Math.max(0, px(clientY) - r.top)) * k
  el.style.setProperty('--x', `${x}px`)
  el.style.setProperty('--y', `${y}px`)
  el.style.setProperty('--d', `${2.2 * Math.hypot(Math.max(x, r.width * k - x), Math.max(y, r.height * k - y))}px`)
}

/** On a card it covers the cover, or the whole card when it is a row (.ringw) or something in Home's panels (.qp), or a cover of Discovery (.dsc). Their ::after is the light, so it gets an element of its own. */
function ripple(card: Element, clientX: number, clientY: number) {
  const on = card.querySelector('.cov') ?? card.closest('.ringw') ?? (card.closest('.qp, .dsc') ? card : null)
  if (!on || still()) return
  const clip = document.createElement('i')
  const dot = document.createElement('i')
  clip.className = 'rpl'
  clip.ariaHidden = 'true'
  aim(dot, on, clientX, clientY)
  clip.append(dot)
  on.append(clip)
  const a = dot.animate(RIPPLE, RIPPLE_TIME)
  a.onfinish = a.oncancel = () => clip.remove()
}

/** With the mouse it starts at once; a finger may be about to scroll, and Discovery's covers to be dragged, so those get a moment first. */
function pressCard(e: PointerEvent) {
  const card = (e.target as Element).closest?.('.app .card, .app .qp button, .app .dsc')
  if (!card || e.button || (e.target as Element).closest('.dsr')) return
  const go = () => ripple(card, e.clientX, e.clientY)
  if (e.pointerType !== 'touch' && !card.matches('.dsc')) return go()
  const end = (start: boolean) => {
    window.clearTimeout(wait)
    for (const [k, f] of on) document.removeEventListener(k, f, true)
    if (start) go()
  }
  const on: [string, (m: Event) => void][] = [
    ['pointerup', () => end(true)],
    ['pointercancel', () => end(false)],
    ['pointermove', (m) => Math.hypot((m as PointerEvent).clientX - e.clientX, (m as PointerEvent).clientY - e.clientY) > 8 && end(false)],
  ]
  const wait = window.setTimeout(() => end(true), 80)
  for (const [k, f] of on) document.addEventListener(k, f, true)
}

export function installFx() {
  document.addEventListener('pointerdown', (e) => {
    lamp(e)
    pressCard(e)
    const b = (e.target as Element).closest?.<HTMLElement>('.app .ib, .app .chip, .app .nv, .app .play, .app .send')
    if (!b || still()) return
    aim(b, b, e.clientX, e.clientY)
    b.animate(RIPPLE, { ...RIPPLE_TIME, pseudoElement: '::after' })
  })
  document.addEventListener('pointermove', (e) => {
    lamp(e)
  })
  // before React's own click handler changes the icon, like in the design
  document.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element).closest?.<HTMLElement>('.app [data-fx]')
      const svg = b?.querySelector('svg')
      if (svg) anim(svg, MOVES[b!.dataset.fx!], { duration: 480, easing: 'cubic-bezier(.34,1.45,.5,1)' })
    },
    true,
  )
}
