/** Song rows of the design, desktop and phone, and the small pieces the list pages share. */
import { box, winH } from '../design/scale'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { actions, trackDrag, type ActionTarget } from '../actions/actions'
import { setLike } from '../actions/ops'
import { useTrackGesture } from '../components/list/useTrackGesture'
import { ArtistLinks } from '../components/ArtistPicker'
import { formatTime, useToast } from '../components/ui'
import { albumHref } from '../shell/routes'
import type { Album, Track } from '../state/library'
import { useIsLiked } from '../state/likes'
import { fmtClock } from '../state/releaseViews'
import { usePreview, togglePreview } from '../state/preview'
import { useIsPhone } from '../state/viewport'
import { learned } from './hints'
import { Eq3, Pb, Sym, Thumb, cx, sx, type Pic, Ib, Chip } from './kit'
import { useOutside } from './outside'

export const songsN = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'song' : 'songs'}`
export const albumsN = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'album' : 'albums'}`
/** one, two and three */
export const and = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : (a[0] ?? ''))
export const isHiRes = (bitDepth?: number, sampleRate?: number) => (bitDepth ?? 16) > 16 || (sampleRate ?? 44100) > 48000
export const qualityWord = (bitDepth?: number, sampleRate?: number) => (isHiRes(bitDepth, sampleRate) ? 'Hi-Res' : 'Lossless')
/** "46 min" · "1 hr 55 min" · "5 days" */
export function lengthText(sec: number): string {
  const m = Math.round(sec / 60)
  return m > 2880 ? `${Math.round(m / 1440)} days` : m > 59 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`
}
/** "Today" · "3 days ago" · "26 November" · "12 March 2024" */
export function agoText(iso: string | number | undefined | null, now = Date.now()): string {
  const d = new Date(iso ?? NaN)
  if (Number.isNaN(d.getTime())) return ''
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) })
}
/** When an album came out: the day when it is known, else the year. */
export function releasedText(a: { date?: string; year?: number }): string {
  if (a.date && /^\d{4}-\d{2}-\d{2}/.test(a.date)) return new Date(`${a.date.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return a.year ? String(a.year) : 'Unknown'
}
export const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
/** "today at 12:00" · "yesterday at 22:00" · "on 12 December" */
export function atText(ms: number): string {
  const d = Math.round((midnight(Date.now()) - midnight(ms)) / 86_400_000)
  return d === 0 ? `today at ${fmtClock(ms)}` : d === 1 ? `yesterday at ${fmtClock(ms)}` : d === -1 ? `tomorrow at ${fmtClock(ms)}` : `on ${new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`
}
export const shortAgo = (iso: string | undefined) => {
  const t = agoText(iso)
  return /\d{4}$/.test(t) ? new Date(iso!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : t
}

/* A press on a row plays the song, one on these names opens the page. On the phone the names aren't links: a finger
   that wants the song would hit them all the time, and the row's menu goes to both. */

/** The song's artists, each a link to their page. */
export const ArtistNames = ({ track }: { track: Track }) => <ArtistLinks track={track} linkProps={{ className: 'rlk' }} />
/** An album's name, a link to its page. */
export const AlbumName = ({ album }: { album: Album | undefined }) =>
  album ? (
    <span className="mm-1">
      <a href={albumHref(album.id)} className="rlk" draggable={false}>
        {album.title}
      </a>
    </span>
  ) : null

export interface Grip {
  label: string
  down: (e: PointerEvent<HTMLButtonElement>) => void
  move: (e: PointerEvent) => void
  up: () => void
  key: (e: KeyboardEvent) => void
}

export interface SongRowProps {
  /** which columns: library (default), album `atr`, artist `prow`, playlist `lrw` */
  kind?: '' | 'atr' | 'prow' | 'lrw'
  n: number | string
  track?: Track | null
  title: string
  sub?: ReactNode
  /** phone's second line, when it isn't `sub` */
  phoneSub?: ReactNode
  pic?: Pic
  /** the text columns between the title and the heart */
  cols?: ReactNode[]
  current: boolean
  playing: boolean
  onPlay: () => void
  target?: ActionTarget
  /** no longer in the library */
  gone?: boolean
  /** can't play here: greyed, but its menu stays */
  dim?: boolean
  onRemove?: () => void
  grip?: Grip
  lift?: boolean
  part?: boolean
  tf?: string
}

const IB44 = sx('width: 44px; height: 44px; padding: 0; border-radius: 22px; background: none; display: grid; place-items: center')

export function SongRow(p: SongRowProps) {
  const phone = useIsPhone()
  return phone ? <PhoneRow {...p} /> : <DeskRow {...p} />
}

function Heart({ id, title }: { id: string; title: string }) {
  const liked = useIsLiked(id)
  const toast = useToast()
  const l = `${liked ? 'Unlike' : 'Like'} ${title}`
  return (
    <Ib bare className={cx('lk', liked && 'on')} fx="heart" label={l} on={liked} onClick={() => setLike(toast, id, !liked, { quiet: true })} style={sx('width: 44px; height: 44px; padding: 0; border-radius: 22px; place-items: center')}>
      <Sym name={liked ? 'favorite-fill' : 'favorite'} size={22} />
    </Ib>
  )
}

const rowClass = (p: SongRowProps) => cx('srow', p.kind, p.current && 'cur', (p.gone || p.dim) && 'gone', p.lift && 'lift', p.part && 'part')

function DeskRow(p: SongRowProps) {
  const { track: t, title, kind = '' } = p
  const now = p.current && p.playing
  const menu = (e: MouseEvent) => (e.preventDefault(), p.target && actions.menu(p.target, e))
  const drag = t && !p.grip ? (trackDrag(() => [t.id], `${t.title}, ${t.artist}`) as React.HTMLAttributes<HTMLDivElement>) : undefined
  return (
    <div className={rowClass(p)} style={p.tf ? { transform: p.tf } : undefined} onContextMenu={menu} {...drag}>
      {kind === 'lrw' && (
        <span className="gcol">
          {p.grip && (
            <button type="button" className="grip" title="Drag to move" aria-label={p.grip.label} onPointerDown={p.grip.down} onPointerMove={p.grip.move} onPointerUp={p.grip.up} onPointerCancel={p.grip.up} onKeyDown={p.grip.key}>
              <Sym name="drag_indicator" size={22} />
            </button>
          )}
        </span>
      )}
      <button type="button" className="sgo" onClick={p.onPlay} aria-label={`Play ${title}`} />
      <span className="sn">
        {now ? (
          <Eq3 />
        ) : (
          <>
            <span className="num">{p.n}</span>
            <span className="tri">
              <Sym name="play_arrow-fill" size={22} />
            </span>
          </>
        )}
      </span>
      {p.pic && <Thumb pic={p.pic} style={sx('width: 48px; height: 48px; border-radius: 12px; object-fit: cover')} />}
      <span style={sx('min-width: 0; line-height: 1.3')}>
        <span className="el st" style={{ fontSize: 17 }}>
          <span className="mm-1">{title}</span>
        </span>
        {p.sub != null && (
          <span className="el" style={sx('color: var(--q); font-size: 15px')}>
            <span className="mm-1">{p.sub}</span>
          </span>
        )}
      </span>
      {p.cols?.map((c, i) => (
        <span key={i} className={cx(typeof c === 'object' ? '' : 'mm-1', 'rq')} style={kind === 'atr' || kind === 'prow' ? { textAlign: 'right' } : undefined}>
          {c}
        </span>
      ))}
      <span className="mm-cell">{t && !p.gone && <Heart id={t.id} title={title} />}</span>
      <span className="rq" style={sx('text-align: right; font-variant-numeric: tabular-nums')}>
        {t?.duration ? formatTime(t.duration) : ''}
      </span>
      <span className="mm-cell">
        {p.gone ? (
          <Ib bare  fx={null} style={IB44} label={`Remove ${title}`} onClick={p.onRemove}>
            <Sym name="close" size={22} />
          </Ib>
        ) : (
          p.target && (
            <Ib bare style={IB44} label={`More for ${title}`} onClick={(e) => actions.menu(p.target!, e.currentTarget)}>
              <Sym name="more_horiz" />
            </Ib>
          )
        )}
      </span>
    </div>
  )
}

function PhoneRow(p: SongRowProps) {
  const { track: t, title } = p
  const now = p.current && p.playing
  const liked = useIsLiked(t?.id)
  const toast = useToast()
  const g = useTrackGesture({
    enabled: !p.gone,
    exclude: '.grip, .pb',
    onHold: () => p.target && actions.menu(p.target),
    onLike: t
      ? () => {
          learned('swipe')
          setLike(toast, t.id, !liked)
        }
      : undefined,
    onRemove: p.onRemove,
  })
  return (
    <div className="mm-swipe">
      {g.dx !== 0 && (
        <span className={cx('mm-under', g.dx < 0 && 'rm')} aria-hidden>
          <Sym name={g.dx < 0 ? 'close' : liked ? 'favorite-fill' : 'favorite'} />
        </span>
      )}
      <div
        className={cx(rowClass({ ...p, kind: '' }), 'psr')}
        style={{ transform: g.dx ? `translateX(${g.dx}px)` : p.tf, ...(g.swiping ? { transition: 'none', background: 'var(--bg)' } : null) }}
        onPointerDown={g.down}
        onPointerMove={g.move}
        onPointerUp={g.end}
        onPointerCancel={g.end}
        onClickCapture={g.clickCapture}
        onContextMenu={(e) => e.preventDefault()}
      >
        <button type="button" className="sgo" onClick={p.onPlay} aria-label={`Play ${title}`} />
        {p.pic ? (
          <span className="pcv">
            <Thumb pic={p.pic} />
            {now && (
              <i>
                <Eq3 />
              </i>
            )}
          </span>
        ) : (
          <span className="pno">{now ? <Eq3 /> : p.n}</span>
        )}
        <span className="ptx">
          <span className="el st">{title}</span>
          <span className="el ss">{p.phoneSub ?? p.sub}</span>
        </span>
        <span className="plk2">{liked && <Sym name="favorite-fill" size={18} />}</span>
        {p.gone ? <Pb label={`Remove ${title}`} icon="close" size={22} onClick={p.onRemove} /> : p.target && <Pb label={`More for ${title}`} icon="more_vert" size={22} onClick={(e) => actions.menu(p.target!, e.currentTarget)} />}
        {p.grip && (
          <button type="button" className="grip pgr" aria-label={p.grip.label} onPointerDown={p.grip.down} onPointerMove={p.grip.move} onPointerUp={p.grip.up} onPointerCancel={p.grip.up} onKeyDown={p.grip.key}>
            <Sym name="drag_indicator" size={22} />
          </button>
        )}
      </div>
    </div>
  )
}

/** The names over the columns. */
export const RowHead = ({ kind = '', cols }: { kind?: string; cols: [string, boolean?][] }) => (
  <div className={cx('srow shead2', kind)} aria-hidden="true">
    {cols.map(([t, right], i) => (
      <span key={i} className={t === '#' ? 'sn' : undefined} style={right ? { textAlign: 'right' } : undefined}>
        {t}
      </span>
    ))}
  </div>
)

/* ── Sort / order button with its popup ─────────────── */

export function SortChip<T extends string>({ label, value, options, onChange, extra, compact, style }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; extra?: { label: string; on: boolean; toggle: () => void }; compact?: boolean; style?: CSSProperties }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useOutside(open, (el) => !!ref.current?.contains(el), () => setOpen(false), true)
  useEffect(() => {
    if (!open) return
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), e.preventDefault(), setOpen(false))
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('keydown', esc, true)
    }
  }, [open])
  const at = options.find((o) => o.value === value)?.label ?? ''
  // opens upwards when the player would cover its end
  const [up, setUp] = useState(false)
  const toggle = () => {
    const b = ref.current && box(ref.current)
    const h = (options.length + (extra ? 1 : 0)) * 52 + 22
    setUp(!!b && winH() - 170 - b.bottom < h && b.top - 70 > h)
    setOpen(!open)
  }
  const row = (l: string, on: boolean, act: () => void, role: string) => (
    <button key={l} type="button" className="nv" role={role} aria-checked={on} onClick={() => (setOpen(false), act())} style={sx('width: 100%; height: 48px; padding: 0 16px 0 20px; border-radius: 24px; font-size: 16px; text-align: left; display: flex; align-items: center')}>
      <span style={{ flex: 1 }}>{l}</span>
      {on && <Sym name="check" size={22} />}
    </button>
  )
  return (
    <div style={{ position: 'relative', zIndex: 3 }} ref={ref}>
      <Chip aria-expanded={open} aria-label={`${label}, ${at}`} onClick={toggle} style={compact ? { whiteSpace: 'nowrap', width: 48, padding: 0, justifyContent: 'center' } : { whiteSpace: 'nowrap', padding: '0 20px 0 16px', ...style }}>
        <Sym name="swap_vert" size={22} />
        {!compact && at}
      </Chip>
      {open && (
        <div className="pill pop" role="menu" aria-label={label} style={sx(`position: absolute; right: 0; ${up ? 'bottom' : 'top'}: calc(100% + 10px); width: 240px; padding: 8px; border-radius: 32px; transform-origin: 80% ${up ? '100%' : '0'}; display: grid; gap: 4px`)}>
          {options.map((o) => row(o.label, o.value === value, () => onChange(o.value), 'menuitemradio'))}
          {extra && row(extra.label, extra.on, extra.toggle, 'menuitemcheckbox')}
        </div>
      )}
    </div>
  )
}

/* ── 30-second previews ─────────────────────────────── */

/** A preview's state and its press. `id`: what is previewing (its key, or what the key starts with). */
export function usePreviewOf(id: string, load: () => Promise<{ key: string; url: string } | null>) {
  const pv = usePreview()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const on = !!pv.key && (pv.key === id || pv.key.startsWith(`${id}#`))
  const press = () => {
    if (on) return togglePreview(pv.key!, '')
    if (busy) return
    setBusy(true)
    load()
      .then(
        (c) => (c ? togglePreview(c.key, c.url) : void toast.show({ text: 'No preview for this one' })),
        () => void toast.show({ text: 'Couldn’t reach Deezer for a preview' }),
      )
      .finally(() => setBusy(false))
  }
  return { on, busy, press, pct: on ? pv.progress * 100 : 0 }
}

export function PreviewChip({ id, load, title, width, play }: { id: string; load: () => Promise<{ key: string; url: string } | null>; title: string; width: number; play?: () => void }) {
  const p = usePreviewOf(id, load)
  return (
    <Chip className="pvb" onClick={play ?? p.press} aria-label={`${play ? 'Play' : p.on ? 'Stop' : 'Preview'} ${title}`} aria-busy={p.busy || undefined} style={{ width, minHeight: 44, padding: '0 16px 0 12px', gap: 8, borderRadius: 22, flex: 'none' }}>
      <b aria-hidden="true" style={{ width: `${p.pct}%` }} />
      <Sym name={p.on ? 'stop-fill' : 'play_arrow-fill'} size={22} />
      {play ? 'Play' : p.on ? 'Stop' : 'Preview'}
    </Chip>
  )
}
