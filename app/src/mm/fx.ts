/**
 * What a press looks like: the soft light that spreads from the finger or pointer inside a button, the small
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

export function installFx() {
  document.addEventListener('pointerdown', (e) => {
    lamp(e)
    const b = (e.target as Element).closest?.<HTMLElement>('.app .ib, .app .chip, .app .nv, .app .play, .app .send')
    if (!b || still()) return
    const r = box(b)
    const x = px(e.clientX) - r.left
    const y = px(e.clientY) - r.top
    b.style.setProperty('--x', `${x}px`)
    b.style.setProperty('--y', `${y}px`)
    b.style.setProperty('--d', `${2.2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))}px`)
    b.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.05)', opacity: 1 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 0.8, offset: 0.6 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 },
      ],
      { duration: 750, easing: 'cubic-bezier(.2,.7,.3,1)', pseudoElement: '::after' },
    )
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
