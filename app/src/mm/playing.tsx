/** What the player shows and does, shared by the desktop player, the phone's mini player and its full player. */
import { Wavy } from './Wavy'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { setLike } from '../actions/ops'
import { formatTime, useToast } from '../components/ui'
import { useIntroLive } from '../dj/live'
import { ArtistLink } from '../components/ArtistPicker'
import { useCurrent, useDuration, useProgress, contextLine } from '../nowplaying/player'
import { usePlayPause } from '../nowplaying/parts'
import { albumHref, artistHref } from '../shell/routes'
import { djIntroInfo } from '../state/dj'
import { useDjView } from '../state/djUi'
import { useIsLiked } from '../state/likes'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { isIntroId, playerStore, usePlayerPosition } from '../state/player'
import { guest } from '../state/guest'
import { isPreviewId, previewsStore } from '../state/previews'
import { Ib, Pb, Sym, usePicUrl, useGlow } from './kit'

export function useNow() {
  const cur = useCurrent()
  const dj = useDjView()
  const intro = dj.on && isIntroId(cur.id)
  const [ref, url] = usePicUrl({ fileId: cur.album?.cover })
  const col = useGlow(url)
  const recap = dj.on && dj.session?.kind === 'recap'
  return { ...cur, dj, intro, recap, url, coverRef: ref, col, from: dj.on ? 'Your DJ' : cur.p.context ? contextLine(cur.p.context).label : 'Your library', title: intro ? (dj.session?.title ?? 'Your DJ') : (cur.track?.title ?? ''), on: cur.p.playing || cur.p.buffering }
}
export type Now = ReturnType<typeof useNow>

/** Artist and album as links, like the names in song rows. A plain press closes the player's popups first. */
export function NowLinks({ now, away }: { now: Now; away?: string }) {
  const { track, album } = now
  if (!track) return null
  const inLib = !isPreviewId(track.id)
  const heard = inLib ? undefined : previewsStore.get(track.id)
  return (
    <>
      {inLib ? (
        <ArtistLink track={track} className="arl rlk" placement="top-start" onNavigate={(to) => nowPlayingStore.closeAndGo(to)}>
          {track.artist}
        </ArtistLink>
      ) : (
        <button type="button" className="arl rlk" title={track.artist} aria-label={`Open the artist ${track.artist}`} onClick={() => (heard?.libArtistId ? nowPlayingStore.closeAndGo(artistHref(heard.libArtistId)) : guest.open({ id: heard?.artistDz, name: track.artist }))}>
          {track.artist}
        </button>
      )}
      {album && inLib && (
        <>
          <span style={{ flex: 'none', whiteSpace: 'pre' }}>, </span>
          <a
            href={albumHref(album.id)}
            className="npal rlk"
            title={album.title}
            onClick={(e) => {
              if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
              e.preventDefault()
              nowPlayingStore.closeAndGo(albumHref(album.id))
            }}
          >
            {album.title}
          </a>
        </>
      )}
      {away && <span style={{ flex: 'none', whiteSpace: 'pre' }}>, {away}</span>}
    </>
  )
}

/** The words the DJ is saying: said ones in ink, the rest in grey. */
export function DjLine({ id }: { id: string }) {
  const live = useIntroLive(id, true)
  const words = useMemo(() => (djIntroInfo(id)?.line ?? '').split(/\s+/).filter(Boolean), [id])
  // no voice: the whole line at once
  const said = live.kind === 'silent' || !live.kind ? words.length : Math.max(0, live.word + 1)
  return (
    <p>
      {words.slice(0, said).join(' ')}
      <i>
        {said && said < words.length ? ' ' : ''}
        {words.slice(said).join(' ')}
      </i>
    </p>
  )
}

export function DjWords({ id, name, recap }: { id: string; name?: string | null; recap?: boolean }) {
  return (
    <div className="djw" aria-live="polite">
      {name != null && <small>{recap ? name : `Your DJ${name ? `, ${name}` : ''}`}</small>}
      <DjLine id={id} />
    </div>
  )
}
export const DjBars = () => (
  <span className="djm orb" aria-hidden="true">
    <b />
    <b />
    <b />
    <b />
    <b />
  </span>
)

export function Heart({ id, phone }: { id: string; phone?: boolean }) {
  const liked = useIsLiked(id)
  const toast = useToast()
  if (isPreviewId(id)) return null
  const press = () => setLike(toast, id, !liked, { quiet: true })
  const icon = liked ? 'favorite-fill' : 'favorite'
  return phone ? <Pb label="Like" icon={icon} size={28} fx="heart" className="fph" on={liked} onClick={press} /> : <Ib label="Like" icon={icon} fx="heart" on={liked} onClick={press} />
}

/** Play / pause: a circle that squares off while paused. */
export function PlayBig({ size, icon, radius, style }: { size?: number; icon: number; radius: [string, string]; style?: React.CSSProperties }) {
  const { p } = useCurrent()
  const press = usePlayPause()
  const on = p.playing || p.buffering
  return (
    <button
      type="button"
      className="play"
      data-fx="pop"
      onClick={press}
      aria-label={on ? 'Pause' : 'Play'}
      aria-busy={p.buffering || undefined}
      style={{ ...(size ? { width: size, height: size, padding: 0, flex: 'none' } : {}), borderRadius: on ? radius[0] : radius[1], background: 'var(--circle)', color: 'var(--on)', display: 'grid', placeItems: 'center', ...style }}
    >
      <Sym name={on ? 'pause-fill' : 'play_arrow-fill'} size={icon} />
    </button>
  )
}

export const REPEAT = { off: ['repeat', 'turn', 'Repeat is off'], all: ['repeat', 'one', 'Repeating all'], one: ['repeat_one', 'turn', 'Repeating this song'] } as const

/** The progress line. `kind`: seek = the desktop player's top edge, fseek = the phone's full player. */
export function Seek({ kind }: { kind: 'seek' | 'fseek' }) {
  const pos = usePlayerPosition()
  const dur = useDuration()
  const frac = useProgress()
  const [drag, setDrag] = useState<number | null>(null)
  const [hov, setHov] = useState(0)
  const { p, intro } = useNow()
  const { open } = useNowPlayingUi()
  const aim = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))
  }
  const v = drag ?? frac
  const pct = `${v * 100}%`
  const at = drag != null ? drag * dur : pos
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0
    if (!d || intro) return
    e.preventDefault()
    playerStore.seek(Math.max(0, Math.min(dur, pos + d)))
  }
  const bar = (
    <button
      type="button"
      className={kind}
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(dur)}
      aria-valuenow={Math.round(at)}
      aria-valuetext={`${formatTime(at)} of ${formatTime(dur)}`}
      onPointerDown={(e) => {
        if (intro || !dur) return
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag(aim(e))
        setHov(aim(e))
      }}
      onPointerMove={(e) => {
        const h = aim(e)
        setHov(h)
        if (drag != null) setDrag(h)
      }}
      onPointerUp={() => {
        if (drag == null) return
        playerStore.seek(drag * dur)
        setDrag(null)
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={key}
    >
      {kind === 'seek' && <em style={{ left: `${hov * 100}%` }}>{formatTime(hov * dur)}</em>}
      {kind === 'seek' ? (
        <>
          <span style={{ width: '100%', background: 'var(--rest)' }} />
          <span style={{ width: pct, background: 'var(--blue)' }} />
        </>
      ) : (
        <Wavy seek pct={v * 100} run={open && p.playing && !p.buffering && drag == null && !intro} />
      )}
      <i style={{ left: pct }} />
    </button>
  )
  if (kind === 'seek') return bar
  return (
    <>
      {bar}
      <div className="fpx">
        <span>{formatTime(at)}</span>
        <span>{formatTime(dur)}</span>
      </div>
    </>
  )
}

/** Right-click, or hold on a touch screen. A hold swallows the click that follows it. */
export function useHold(run: () => void) {
  const t = useRef(0)
  const held = useRef(false)
  useEffect(() => () => window.clearTimeout(t.current), [])
  const fire = () => {
    window.clearTimeout(t.current)
    if (held.current) return
    held.current = true
    run()
  }
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      held.current = false
      window.clearTimeout(t.current)
      if (e.pointerType !== 'mouse') t.current = window.setTimeout(fire, 480)
    },
    onPointerUp: () => window.clearTimeout(t.current),
    onPointerCancel: () => window.clearTimeout(t.current),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      fire()
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return
      held.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
