/** The pieces of Home: the mix for now as one big picture, the rows of what was played last, the wide mixes and the artists with their radio. */
import type { MouseEvent, ReactNode } from 'react'
import { actions } from '../actions/actions'
import { partOfHour } from '../lib/daymix'
import { radioId } from '../lib/mixing'
import { go, mixHref } from '../shell/routes'
import { playDiscovery, type DiscoveryMix } from '../state/discovery'
import type { Catalogue } from '../state/library'
import { playMix, type MixPlan } from '../state/mixes'
import { playerStore, usePlayer } from '../state/player'
import { radioStore } from '../state/radio'
import { Chip, Eq3, Picture, Sym, cx, useGlow, usePicUrl, type Pic } from './kit'
import { mixText, mixTint } from './mixCards'
import { mixPic } from './pics'

/** The round button on a card. It sits inside the card's own button, so it is a span. */
function Go({ live, title, onPlay, size = 28 }: { live: boolean; title: string; onPlay: () => void; size?: number }) {
  return (
    <span
      className="go"
      role="button"
      aria-label={`${live ? 'Pause' : 'Play'} ${title}`}
      onClick={(e) => {
        e.stopPropagation()
        onPlay()
      }}
    >
      <Sym name={live ? 'pause-fill' : 'play_arrow-fill'} size={size} />
    </span>
  )
}

/** What a mix is made of, in a few words: who is in it, or why it exists. */
function mixWho(c: Catalogue, m: MixPlan): string {
  if (m.kind === 'disc') return 'Songs you don’t have, from artists close to yours'
  if (m.kind === 'daily') {
    const n = new Map<string, number>()
    for (const id of m.trackIds) {
      const a = c.tracks[id]?.artistId
      if (a) n.set(a, (n.get(a) ?? 0) + 1)
    }
    const names = [...n].sort((a, b) => b[1] - a[1]).map(([id]) => c.artists[id]?.name).filter(Boolean)
    return names.slice(0, 3).join(', ') + (names.length > 3 ? ' and more' : '')
  }
  return (m.why ?? '').replace(/[.\s]+$/, '').replace(/'/g, '’')
}

function useMix(m: MixPlan) {
  const p = usePlayer()
  const current = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === m.id
  return {
    current,
    live: current && p.playing,
    play: () => (current ? playerStore.toggle() : m.kind === 'disc' ? void playDiscovery(m as DiscoveryMix) : playMix(m)),
    open: () => go(mixHref(m.id)),
    menu: m.kind === 'disc' ? undefined : (e: MouseEvent) => (e.preventDefault(), actions.menu({ kind: 'mix', mixId: m.id }, e)),
  }
}

/** The mix for this moment. */
export function BigMix({ c, m }: { c: Catalogue; m: MixPlan }) {
  const { current, live, play, open, menu } = useMix(m)
  const [title, sub] = mixText(m)
  return (
    <button type="button" className="card hday" data-part={m.kind === 'day' ? partOfHour(new Date().getHours()) : undefined} onClick={open} onContextMenu={menu} aria-label={`${title}, mix`}>
      <span className={cx('cov', current && 'live')} style={{ color: mixTint(m) }}>
        <Picture pic={mixPic(c, m, true)} r="inherit" className="art" />
        <span className="htx">
          <b>{title}</b>
          <span>{sub}</span>
          <span>{mixWho(c, m)}</span>
        </span>
        <Go live={live} title={title} onPlay={play} size={36} />
      </span>
    </button>
  )
}

/** One of the last things played. */
export function JumpRow({ title, sub, pic, current, playing, onOpen, onPlay, onMenu }: { title: string; sub: ReactNode; pic: Pic; current: boolean; playing: boolean; onOpen: () => void; onPlay: () => void; onMenu?: (e: MouseEvent) => void }) {
  const live = current && playing
  return (
    <span className="ringw">
      <button type="button" className="card pill jrow" onClick={onOpen} onContextMenu={onMenu && ((e) => (e.preventDefault(), onMenu(e)))} aria-label={title}>
        <Picture pic={pic} r={pic.round ? '50%' : 'var(--jr)'} className="jpic" />
        <span className="jtx">
          <span className="mm-1">{title}</span>
          <span className="mm-1">{sub}</span>
        </span>
        {live && <Eq3 />}
        <Go live={live} title={title} onPlay={onPlay} size={24} />
      </button>
    </span>
  )
}

/** A mix with what is in it beside the cover. */
export function WideMix({ c, m }: { c: Catalogue; m: MixPlan }) {
  const { current, live, play, open, menu } = useMix(m)
  const [title, sub] = mixText(m)
  const pic = mixPic(c, m)
  const [ref, url] = usePicUrl(pic)
  const glow = useGlow(url)
  return (
    <button type="button" ref={ref} className="card mwide" onClick={open} onContextMenu={menu} aria-label={`${title}, mix`}>
      <span className={cx('cov', current && 'live')} style={{ color: mixTint(m) ?? glow, borderRadius: 24 }}>
        <Picture pic={pic} r="24px" className="art" />
        <Go live={live} title={title} onPlay={play} />
      </span>
      <span className="mtx">
        <span className="mm-1">{title}</span>
        <span className="mm-1">
          {live && <Eq3 style={{ marginRight: 8 }} />}
          {sub}
        </span>
        <span>{mixWho(c, m)}</span>
      </span>
    </button>
  )
}

/** Under an artist: a radio that starts from them. */
export function ArtistRadio({ id, name }: { id: string; name: string }) {
  const p = usePlayer()
  const seed = { type: 'artist', id } as const
  const on = p.index >= 0 && p.context?.kind === 'radio' && p.context.id === radioId(seed)
  return (
    <Chip onClick={() => (on ? playerStore.toggle() : radioStore.start(seed))} aria-pressed={on} aria-label={`${name} radio`}>
      <span className={cx('wv', on && p.playing && 'run')}>
        <Sym name="graphic_eq" size={20} />
      </span>
      Radio
    </Chip>
  )
}
