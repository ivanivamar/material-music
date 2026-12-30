/**
 * The mixes on Home, as Material's carousel (30 Dec 2026): a large place at the left, then smaller and smaller ones, and
 * the pictures slide through them, round and round. Pressing a small one only brings it to the front; music starts with
 * Play. The arrows are part of the large card and travel with it; where they are pressed (.qha) stays still, so several
 * quick presses in a row work. Drag it, swipe it, or use a trackpad or the arrow keys.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { px } from '../design/scale'
import { partOfHour } from '../lib/daymix'
import type { Catalogue } from '../state/library'
import type { MixPlan } from '../state/mixes'
import { playerStore } from '../state/player'
import { DAY_LOOK, DayDial, type FlatLook } from './DaySky'
import { DISCOVERY_LOOK, DiscoveryDial } from './DiscoveryCover'
import { useIsPhone } from '../state/viewport'
import { still } from './fx'
import { mixWho, playLabel, PlayIcon, useMix } from './homeParts'
import { Chip, Picture, Sym, cx, type Pic } from './kit'
import { mixText } from './mixCards'
import { coverPic } from './pics'

const part = () => partOfHour(new Date().getHours())

interface Look {
  /** the name on the small card, and the one on the large */
  short: string
  name: string
  line: string
  all: string
  pic?: Pic
  flat?: FlatLook & { dial: ReactNode }
}

/** Day mix, what brings your own music back, the mixes by their genre, and last what you don't have. */
const ORDER = ['day', 'redis', 'deep', 'daily', 'disc']

function looks(c: Catalogue, mixes: MixPlan[]): { m: MixPlan; look: Look }[] {
  const used = new Set<string>()
  return [...mixes]
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    .map((m) => {
      const n = m.trackIds.length
      const who = mixWho(c, m)
      if (m.kind === 'day') {
        const [name, until] = mixText(m)
        return { m, look: { short: 'Day mix', name, line: `${who.split('. ')[0].replace(/^.*?: (.)/, (_, x: string) => x.toUpperCase())}, ${until.replace(/^Day mix, /, '')}`, all: `See all ${n}`, flat: { ...DAY_LOOK[part()], dial: <DayDial part={part()} /> } } }
      }
      if (m.kind === 'disc') return { m, look: { short: 'Discovery', name: 'Discovery', line: who, all: 'See the songs', flat: { ...DISCOVERY_LOOK, dial: <DiscoveryDial /> } } }
      // one whole cover each, and not the same one twice
      const covers = m.coverAlbums.map((id) => c.albums[id]?.cover).filter((x): x is string => !!x)
      const cover = covers.find((x) => !used.has(x)) ?? covers[0]
      if (cover) used.add(cover)
      const name = m.kind === 'daily' ? m.title.split(' · ')[0] : m.title
      return { m, look: { short: name, name, line: who, all: `See all ${n}`, pic: coverPic(cover) } }
    })
}

const Arrows = () => (
  <span className="qhf" aria-hidden="true">
    <i>
      <Sym name="chevron_left" size={30} />
    </i>
    <i>
      <Sym name="chevron_right" size={30} />
    </i>
  </span>
)

function MixSlide({ m, look, on, onShow }: { m: MixPlan; look: Look; on: boolean; onShow: () => void }) {
  const { live, play, open, menu } = useMix(m)
  const { flat } = look
  const phone = useIsPhone()
  return (
    <div className={cx('qhv', on && 'on', flat && 'fl')} style={flat && { background: flat.bg, color: flat.dark }} onContextMenu={menu}>
      {flat ? <span className="qhi">{flat.dial}</span> : <Picture pic={look.pic!} r="0" className="qhi" />}
      <button type="button" className="qhk" aria-label={`Show ${look.short}`} inert={on} onClick={onShow} />
      <span className="qhn" aria-hidden="true">
        {look.short}
      </span>
      <div className={cx('qhd', look.name.length > 32 && 'long')} inert={!on}>
        <b>{look.name}</b>
        <p>{look.line}</p>
        <div>
          <Chip lead onClick={play} aria-label={playLabel(live, look.name)}>
            <PlayIcon live={live} size={26} />
            {live ? 'Pause' : 'Play'}
          </Chip>
          <Chip className="qhg" onClick={open}>
            {phone ? 'See all' : look.all}
          </Chip>
          <Arrows />
        </div>
      </div>
    </div>
  )
}

/** The widths of the places, as parts of the row. */
function places(w: number, count: number): number[] {
  const all = w < 500 ? [0.79, 0.21] : w >= 1240 ? [0.41, 0.21, 0.165, 0.122, 0.093] : w >= 860 ? [0.48, 0.235, 0.165, 0.12] : [0.6, 0.235, 0.165]
  // it goes round, so one picture is always waiting outside
  const some = all.slice(0, Math.max(1, Math.min(all.length, count - 1)))
  const sum = some.reduce((a, b) => a + b, 0)
  return some.map((f) => f / sum)
}

/** Puts every picture where it is at `at` (a whole number: that one is in the large place). */
function draw(row: HTMLElement, at: number): number {
  const w = row.offsetWidth
  const h = row.offsetHeight
  const slides = row.querySelectorAll<HTMLElement>('.qhv')
  const count = slides.length
  if (!w || !count) return 1
  const phone = w < 500
  const gap = phone ? 8 : 12
  const edge = w >= 1240 ? 36 : phone ? 22 : 28
  const parts = places(w, count)
  const free = w - gap * (parts.length - 1)
  // before the first place and after the last one a picture has no width
  const wide = [0, ...parts.map((f) => f * free), 0]
  const left = [-gap]
  for (let i = 0; i < parts.length; i++) left.push(i ? left[i] + wide[i] + gap : 0)
  left.push(w + gap)
  const end = parts.length + 1
  const large = wide[1]
  slides.forEach((el, i) => {
    const p = (((i - at + 1) % count) + count) % count
    const a = Math.min(Math.floor(p), end)
    const b = Math.min(a + 1, end)
    const t = p - Math.floor(p)
    const x = left[a] + (left[b] - left[a]) * t
    const v = wide[a] + (wide[b] - wide[a]) * t
    const near = Math.max(0, 1 - Math.abs(p - 1))
    const words = Math.max(0, 1 - Math.abs(p - 1) * 2.2)
    const s = el.style
    s.left = `${x.toFixed(2)}px`
    s.width = `${v.toFixed(2)}px`
    s.visibility = v < 2 ? 'hidden' : 'visible'
    s.setProperty('--op', words.toFixed(3))
    s.setProperty('--cl', (Math.max(0, 1 - words * 2) * Math.min(1, Math.max(0, (v - 80) / 36))).toFixed(3))
    s.setProperty('--tw', `${Math.round(large - 2 * edge)}px`)
    if (!el.classList.contains('fl')) return
    // the words keep clear of the shape
    s.setProperty('--tf', `${Math.round(large - edge - (phone ? 22 : (Math.min(h * 0.46, large * 0.33) + 26 + 14)))}px`)
    // a drawn one: its shape is in the middle of a small card and at the top right of the large one
    const g = el.querySelector<HTMLElement>('.qhi')!.style
    const big = phone ? 118 : Math.min(h * 0.46, large * 0.33)
    const small = Math.min(v * 0.82, 220, h * 0.56)
    const z = Math.min(small + (big - small) * near, v * 0.84)
    const cx0 = (v - z) / 2
    const cy0 = (h - small) * 0.42
    g.width = g.height = `${z.toFixed(1)}px`
    g.left = `${(cx0 + (v - z - (phone ? 18 : 26) - cx0) * near).toFixed(1)}px`
    g.top = `${(cy0 + ((phone ? 18 : 22) - cy0) * near).toFixed(1)}px`
  })
  // the long dot goes along with the pictures
  row.querySelectorAll<HTMLElement>('.qhp i').forEach((dot, i) => {
    const d = (((i - at) % count) + count) % count
    dot.style.setProperty('--k', Math.max(0, 1 - Math.min(d, count - d)).toFixed(3))
  })
  const arrows = row.querySelector<HTMLElement>('.qha')
  if (arrows) arrows.style.left = `${Math.round(large - arrows.offsetWidth - edge)}px`
  return large + gap
}

export function MixCarousel({ c, mixes }: { c: Catalogue; mixes: MixPlan[] }) {
  const list = looks(c, mixes)
  const count = list.length
  const row = useRef<HTMLElement>(null)
  // opens on the mix that is on, else on the one for now
  const [id, setId] = useState(() => {
    const p = playerStore.get()
    return p.index >= 0 && p.context?.kind === 'mix' ? p.context.id : undefined
  })
  const now = Math.max(0, list.findIndex(({ m }) => m.id === id))
  const move = useRef({ at: now, to: now, raf: 0, step: 300, dragged: false, count, ids: list.map(({ m }) => m.id) })

  // a mix came or went: stay on the one that is in front
  useLayoutEffect(() => {
    const v = move.current
    const ids = list.map(({ m }) => m.id)
    if (ids.join() !== v.ids.join()) {
      cancelAnimationFrame(v.raf)
      Object.assign(v, { ids, count, at: now, to: now })
    }
    v.step = draw(row.current!, v.at)
  })

  const slide = (to: number) => {
    const v = move.current
    const el = row.current
    if (!el) return
    v.to = to
    setId(v.ids[((to % v.count) + v.count) % v.count])
    cancelAnimationFrame(v.raf)
    if (still()) {
      v.at = to
      draw(el, to)
      return
    }
    const from = v.at
    const time = 460 + 70 * Math.min(4, Math.abs(to - from))
    const start = performance.now()
    const frame = (t: number) => {
      const u = Math.max(0, Math.min(1, (t - start) / time))
      v.at = from + (to - from) * (1 - (1 - u) ** 4)
      draw(el, v.at)
      if (u < 1) v.raf = requestAnimationFrame(frame)
    }
    v.raf = requestAnimationFrame(frame)
  }
  /** Always forwards, to the picture that was pressed. */
  const show = (i: number) => {
    const v = move.current
    if (!v.dragged) slide(v.to + ((((i - v.to) % v.count) + v.count) % v.count))
  }

  const slideRef = useRef(slide)
  slideRef.current = slide
  useEffect(() => {
    const el = row.current!
    const v = move.current
    const size = new ResizeObserver(() => (v.step = draw(el, v.at)))
    size.observe(el)
    let from: { x: number; at: number; on: boolean } | null = null
    let rest = 0
    // a short push is enough for the next one
    const settle = () => {
      const by = v.at - v.to
      const near = Math.round(v.at)
      slideRef.current(Math.abs(by) > 0.12 && near === v.to ? v.to + Math.sign(by) : near)
    }
    const down = (e: PointerEvent) => {
      v.dragged = false
      if (e.button || (e.target as Element).closest('.qha, .qhp, .qhd button')) return
      from = { x: px(e.clientX), at: v.at, on: false }
    }
    const drag = (e: PointerEvent) => {
      if (!from) return
      const dx = px(e.clientX) - from.x
      if (!from.on && Math.abs(dx) < 7) return
      if (!from.on) {
        from.on = v.dragged = true
        cancelAnimationFrame(v.raf)
      }
      v.at = from.at - dx / Math.min(v.step, 340)
      draw(el, v.at)
    }
    const up = () => {
      if (from?.on) {
        settle()
        window.setTimeout(() => (v.dragged = false), 0)
      }
      from = null
    }
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      cancelAnimationFrame(v.raf)
      v.at += e.deltaX / 420
      draw(el, v.at)
      window.clearTimeout(rest)
      rest = window.setTimeout(settle, 110)
    }
    const key = (e: KeyboardEvent) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!d) return
      e.preventDefault()
      slideRef.current(v.to + d)
    }
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', drag)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('keydown', key)
    return () => {
      size.disconnect()
      window.clearTimeout(rest)
      cancelAnimationFrame(v.raf)
      window.removeEventListener('pointermove', drag)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('keydown', key)
    }
  }, [])

  return (
    <section ref={row} className={cx('qhx', count < 2 && 'one')} aria-label="Mixes">
      {list.map(({ m, look }, i) => (
        <MixSlide key={m.id} m={m} look={look} on={i === now} onShow={() => show(i)} />
      ))}
      <div className="qha">
        <button type="button" aria-label="Previous mix" onClick={() => slide(move.current.to - 1)} />
        <button type="button" aria-label="Next mix" onClick={() => slide(move.current.to + 1)} />
      </div>
      {/* how many there are, and which one this is */}
      {count > 1 && (
        <div className="qhp">
          {list.map(({ m, look }, i) => (
            <button key={m.id} type="button" aria-label={`Show ${look.short}`} aria-current={i === now} title={look.short} onClick={() => show(i)}>
              <i />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

/** While the mixes are being made. */
export const MixGhost = () => (
  <section className="qhx mm-ghost" aria-label="Making your mixes">
    <i />
    <i />
    <i />
  </section>
)
