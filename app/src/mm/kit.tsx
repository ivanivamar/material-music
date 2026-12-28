/**
 * The Material Music kit: the small parts every screen of the design is made of.
 *
 * The look lives in styles/mm-desk.css and styles/mm-phone.css (copied from the design, one per layout) and
 * uses short class names (ib, chip, card, cov…). What the design writes inline is kept inline here with
 * `sx('…')`, so a component can be read next to the design it comes from.
 */
import { useId, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, MouseEvent, ReactNode, Ref } from 'react'
import { SYMBOLS } from '../design/symbols'
import { useArtTint } from '../design/tint'
import { useLazyCover } from '../lib/covers'

const styles = new Map<string, CSSProperties>()
/** A CSS declaration list ("gap: 4px; margin: 0") as a style object, parsed once. */
export function sx(css: string, more?: CSSProperties): CSSProperties {
  let s = styles.get(css)
  if (!s) {
    const out: Record<string, string> = {}
    for (const d of css.split(';')) {
      const i = d.indexOf(':')
      if (i < 0) continue
      const k = d.slice(0, i).trim()
      out[k.startsWith('--') ? k : k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = d.slice(i + 1).trim()
    }
    styles.set(css, (s = out as CSSProperties))
  }
  return more ? { ...s, ...more } : s
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** An icon of the design: Material Symbols Rounded at weight 700. `name-fill` is the filled drawing. */
export function Sym({ name, size = 24, className }: { name: string; size?: number; className?: string }) {
  const fill = name.endsWith('-fill')
  const base = fill ? name.slice(0, -5) : name
  const p = SYMBOLS[base]
  return (
    <svg aria-hidden="true" className={className} width={size} height={size} viewBox={base === 'favorite' ? '0 -1000 960 960' : '0 -960 960 960'} fill="currentColor" style={{ flex: 'none' }}>
      <path d={p ? p[fill ? 1 : 0] : ''} />
    </svg>
  )
}

/** Which way an icon moves when it is pressed (mm/fx.ts). */
export type Fx = 'pop' | 'next' | 'prev' | 'up' | 'shuf' | 'turn' | 'one' | 'heart'

type Btn = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }

/** The icon button: round, 44px. `bare`: the stylesheet or `style` sizes it. */
export function Ib({ label, icon, size = 24, fx = 'pop', on, bare, className, style, children, ...rest }: Btn & { label: string; icon?: string; size?: number; fx?: Fx | null; on?: boolean; bare?: boolean }) {
  return (
    <button type="button" className={cx('ib', className)} data-fx={fx ?? undefined} aria-label={label} title={label} aria-pressed={on} style={bare ? style : sx('width: 44px; height: 44px; padding: 0; border-radius: 22px; background: none; display: grid; place-items: center; flex: none', style)} {...rest}>
      {icon ? <Sym name={icon} size={size} /> : children}
    </button>
  )
}

/** The same button as the phone draws it (48px, sized by the stylesheet). */
export function Pb({ label, icon, size = 24, fx, on, className, children, ...rest }: Btn & { label: string; icon?: string; size?: number; fx?: Fx; on?: boolean }) {
  return (
    <button type="button" className={cx('ib pb', className)} data-fx={fx} aria-label={label} title={label} aria-pressed={on} {...rest}>
      {icon ? <Sym name={icon} size={size} /> : children}
    </button>
  )
}

export function Chip({ lead, className, children, ...rest }: Btn & { lead?: boolean }) {
  return (
    <button type="button" className={cx('chip', lead && 'lead', className)} {...rest}>
      {children}
    </button>
  )
}

/** The three bars of the song that is playing. */
export const Eq3 = ({ style }: { style?: CSSProperties }) => (
  <span aria-hidden="true" className="eq" style={style}>
    <i />
    <i />
    <i />
  </span>
)

export const Mark = ({ size }: { size: number }) => <span className="mark" aria-hidden="true" style={{ display: 'block', width: size, height: size }} />

/** A row of a popup menu. */
export function MenuRow({ icon, children, onClick, danger }: { icon: string; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" className="nv" role="menuitem" onClick={onClick} style={sx('width: 100%; height: 48px; padding: 0 20px 0 14px; border-radius: 24px; font-size: 16px; text-align: left; white-space: nowrap; display: flex; align-items: center; gap: 14px', danger ? { color: 'var(--err)' } : undefined)}>
      <Sym name={icon} />
      {children}
    </button>
  )
}

/** A switch. Only the switch itself reacts, never the row it sits in: `by` is the id of the words that name it. */
export const Sw = ({ on, by, onClick, disabled }: { on: boolean; by: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="sw" role="switch" aria-checked={on} aria-labelledby={by} disabled={disabled} onClick={onClick}>
    <i>
      <Sym name="check" size={20} />
    </i>
  </button>
)

/** Words with their switch. */
export function SwitchRow({ children, on, onClick, disabled }: { children: ReactNode; on: boolean; onClick: () => void; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="swr">
      <span id={id}>{children}</span>
      <Sw on={on} by={id} disabled={disabled} onClick={onClick} />
    </div>
  )
}

export interface GroupOption<T extends string | number> {
  value: T
  label: ReactNode
  disabled?: boolean
  title?: string
}

/**
 * Options that belong together, joined in one group. `value`: the chosen one, or a list when several can be on.
 * `fill`: they share the width. `look`: a group the design's stylesheet draws itself (Settings, Where).
 */
export function Group<T extends string | number>({ label, value, options, onChange, height = 44, fill, look, className }: { label: string; value: T | T[]; options: GroupOption<T>[]; onChange: (v: T) => void; height?: number; fill?: boolean; look?: 'sch' | 'grs'; className?: string }) {
  const many = Array.isArray(value)
  return (
    <div role="group" aria-label={label} className={cx(look ?? 'grp', fill && !look && 'fill', className)} style={look ? undefined : { ['--gh' as string]: `${height}px` }}>
      {options.map((o) => (
        <Chip key={o.value} aria-pressed={many ? value.includes(o.value) : o.value === value} disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)}>
          {many && (
            <span className="sck">
              <Sym name="check" size={18} />
            </span>
          )}
          {o.label}
        </Chip>
      ))}
    </div>
  )
}

/** The slider, the only one besides the player's own progress line. */
export function Range({ label, value, min = 0, max = 100, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return <input type="range" aria-label={label} min={min} max={max} value={value} onChange={(e) => onChange(+e.target.value)} style={{ ['--p' as string]: `${((value - min) / (max - min)) * 100}%` }} />
}

/** Words you press at the end of a heading: "See all". */
export const TextButton = ({ style, children, ...rest }: Btn) => (
  <button type="button" className="ib mm-tb" style={sx('height: 40px; padding: 0 14px; border-radius: 20px; background: none; color: var(--blue); font-size: 16px; white-space: nowrap', style)} {...rest}>
    {children}
  </button>
)

/* ── Covers ─────────────────────────────────────────── */

export interface Pic {
  /** Drive file id of a cover or photo, with its version */
  fileId?: string | null
  v?: number
  /** or a ready address */
  src?: string | null
  /** or a drawn cover (day mix, Discovery, liked songs), or several covers in a mosaic */
  node?: ReactNode
  mosaic?: string[]
  round?: boolean
  /** what shows while there is no picture */
  icon?: string
}

/** The colour a cover gives off, as the design uses it. */
export function useGlow(url: string | null): string {
  const t = useArtTint(url)
  return t ? `oklch(.6 ${(0.03 + 0.13 * t.chroma).toFixed(3)} ${t.hue})` : 'oklch(.6 .05 262)'
}

const FILL: CSSProperties = { width: '100%', aspectRatio: '1', objectFit: 'cover', display: 'block' }

function Tile({ id }: { id: string }) {
  const [ref, url] = useLazyCover<HTMLSpanElement>(id)
  return <span ref={ref} style={{ background: url ? `center/cover url("${url}")` : 'var(--sel)' }} />
}

/** The picture itself, filling its box; `r` is its corner radius. */
export function Picture({ pic, r, className, style }: { pic: Pic; r: string; className?: string; style?: CSSProperties }) {
  const many = pic.mosaic && pic.mosaic.length >= 4
  const one = pic.fileId ?? (many ? null : pic.mosaic?.[0])
  const [ref, lazy] = useLazyCover<HTMLSpanElement>(pic.src || pic.node ? null : one, pic.fileId ? pic.v : undefined)
  const [bad, setBad] = useState('')
  const got = pic.src ?? lazy
  const url = got === bad ? null : got
  if (pic.node) return <span className={className} style={{ ...FILL, borderRadius: r, overflow: 'hidden', ...style }}>{pic.node}</span>
  if (many)
    return (
      <span className={className} style={{ ...FILL, borderRadius: r, overflow: 'hidden', display: 'grid', gridTemplate: '1fr 1fr / 1fr 1fr', ...style }}>
        {pic.mosaic!.slice(0, 4).map((id, i) => (
          <Tile key={id + i} id={id} />
        ))}
      </span>
    )
  if (url) return <img className={className} src={url} alt="" decoding="async" draggable={false} onError={() => setBad(url)} style={{ ...FILL, borderRadius: r, ...style }} />
  return (
    <span ref={ref} className={className} style={{ ...FILL, borderRadius: r, display: 'grid', placeItems: 'center', background: 'var(--sel)', color: 'var(--q)', ...style }}>
      <Sym name={pic.icon ?? 'music_note'} size={32} />
    </span>
  )
}

/** A small cover sized by the stylesheet (queue, search and DJ rows). `now`: drawn with its row, never a moment later. */
export function Thumb({ pic, style, now, className }: { pic: Pic; className?: string; style?: CSSProperties; now?: boolean }) {
  const one = pic.fileId ?? pic.mosaic?.[0]
  const [ref, lazy] = useLazyCover<HTMLSpanElement>(pic.src || pic.node ? null : one, pic.fileId ? pic.v : undefined)
  const url = pic.src ?? lazy
  if (pic.node)
    return (
      <span className={cx('mm-noimg', className)} style={style}>
        {pic.node}
      </span>
    )
  if (url) return <img className={className} src={url} alt="" decoding={now ? 'sync' : 'async'} draggable={false} style={style} />
  return (
    <span ref={ref} className={cx('mm-noimg', className)} style={style}>
      <Sym name={pic.icon ?? 'music_note'} size={22} />
    </span>
  )
}

/** Picture's address, for the glow around it. */
export function usePicUrl(pic: Pic): [(el: HTMLElement | null) => void, string | null] {
  const [ref, lazy] = useLazyCover<HTMLElement>(pic.src || pic.node ? null : (pic.fileId ?? pic.mosaic?.[0] ?? null), pic.fileId ? pic.v : undefined)
  return [ref, pic.src ?? lazy]
}

/* ── The card ───────────────────────────────────────── */

export interface CardProps {
  title: string
  sub: ReactNode
  pic: Pic
  /** this is what the player is on, and it is playing */
  current?: boolean
  playing?: boolean
  onOpen: () => void
  /** none: the card has no play button */
  onPlay?: () => void
  onMenu?: (e: MouseEvent) => void
  drag?: React.HTMLAttributes<HTMLElement>
  /** centred text (artists on the phone) */
  center?: boolean
}

/** Cover, title and a line under it. The light under the pointer and the play button come from the stylesheet. */
export function Card({ title, sub, pic, current, playing, onOpen, onPlay, onMenu, drag, center }: CardProps) {
  const [ref, url] = usePicUrl(pic)
  const col = useGlow(url)
  const r = pic.round ? '50%' : '24px'
  const live = current && playing
  return (
    <button type="button" ref={ref} {...(drag as object)} className="card" onClick={onOpen} onContextMenu={onMenu ? (e) => (e.preventDefault(), onMenu(e)) : undefined} aria-label={title} style={sx('min-width: 0; padding: 0; background: none', { textAlign: center ? 'center' : 'left' })}>
      <span className={cx('cov', current && 'live')} style={{ color: col, borderRadius: r, ['--r' as string]: r }}>
        <Picture pic={pic} r={r} className="art" />
        {onPlay && (
          <span
            className="go"
            role="button"
            aria-label={`${live ? 'Pause' : 'Play'} ${title}`}
            onClick={(e) => {
              e.stopPropagation()
              onPlay()
            }}
          >
            <Sym name={live ? 'pause-fill' : 'play_arrow-fill'} size={28} />
          </span>
        )}
      </span>
      <span className="ctt" style={sx('display: block; margin-top: 19px; font-size: 16px; line-height: 1.3')}>
        {title}
      </span>
      <span className="cts" style={sx('display: flex; align-items: center; margin-top: 2px; color: var(--q); font-size: 15px; line-height: 1.3', center ? { justifyContent: 'center' } : undefined)}>
        {live && <Eq3 style={{ marginRight: 8 }} />}
        <span>{sub}</span>
      </span>
    </button>
  )
}
