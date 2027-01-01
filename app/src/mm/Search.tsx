/**
 * Search: the field in the desktop top bar with its popup, and the phone's search screen. Results follow the
 * typing; there is no results page. Empty: recent searches and three shortcuts.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useToast, formatTime } from '../components/ui'
import { artistTrackIds, albumTrackIds, playList } from '../pages/library/playback'
import { playPlaylist } from '../actions/ops'
import { albumHref, artistHref, go, href, playlistHref } from '../shell/routes'
import { djDefault, djStore } from '../state/dj'
import { useLibrary, type Album, type Artist, type Track } from '../state/library'
import { playerStore } from '../state/player'
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, usePlaylists, type Playlist } from '../state/playlists'
import { highlight, queryTokens, search, searchStore, suggest, useSearch } from '../state/search'
import { artistInfos } from '../state/views'
import { Chip, Pb, Sym, Thumb, cx, sx, type Pic, Ib } from './kit'
import { openDjGenres, startDj } from './DjPopup'
import { artPic, playlistPic } from './pics'
import { useOutside } from './outside'
import { useOutsideResults } from './outsideResults'

type Kind = 'art' | 'alb' | 'song' | 'pl'
const NAMES: Record<Kind, string> = { art: 'Artists', alb: 'Albums', song: 'Songs', pl: 'Playlists' }
const ORDER: Kind[] = ['art', 'alb', 'song', 'pl']
const CAP: Record<Kind, number> = { art: 2, alb: 2, song: 3, pl: 2 }

interface Row {
  key: string
  kind: Kind
  title: string
  sub: string
  word: string
  pic: Pic
  round?: boolean
  len?: string
  go: () => void
  play: () => void
}
const songs = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'song' : 'songs'}`

export function useSearchBox(focus: () => void, blur: () => void) {
  const { recent } = useSearch()
  const { data } = useLibrary()
  const { list: playlists } = usePlaylists()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [only, setOnly] = useState<Kind | null>(null)
  const [at, setAt] = useState(0)
  const typed = useDeferredValue(q).trim()
  const tokens = useMemo(() => queryTokens(typed), [typed])

  const done = (run: () => void, title?: string) => {
    if (title) searchStore.remember(title)
    setOpen(false)
    setQ('')
    setOnly(null)
    setAt(0)
    blur()
    run()
  }
  const type = (v: string) => {
    setQ(v)
    setOpen(true)
    setOnly(null)
    setAt(0)
  }
  const show = () => {
    if (open) return
    setOpen(true)
    setOnly(null)
    setAt(0)
  }

  const found = useMemo(() => {
    if (!open || !data || !typed) return null
    const r = search(data, typed, playlists)
    const artist = (a: Artist): Row => {
      const n = artistInfos(data).get(a.id)?.tracks ?? 0
      return { key: `a${a.id}`, kind: 'art', title: a.name, sub: songs(n), word: 'Artist', pic: artPic(data, a), round: true, go: () => go(artistHref(a.id)), play: () => playList(artistTrackIds(data, a.id), { kind: 'artist', id: a.id, label: a.name }) }
    }
    const album = (a: Album): Row => ({ key: `b${a.id}`, kind: 'alb', title: a.title, sub: a.artist, word: 'Album', pic: { fileId: a.cover, icon: 'album' }, go: () => go(albumHref(a.id)), play: () => playList(albumTrackIds(data, a.id), { kind: 'album', id: a.id, label: a.title }) })
    const list = (p: Playlist): Row => {
      return { key: `p${p.id}`, kind: 'pl', title: p.name, sub: songs(playlistInfo(data, p).ids.length), word: p.smart ? 'Smart playlist' : 'Playlist', pic: playlistPic(data, p), go: () => go(playlistHref(p.id)), play: () => playPlaylist(p.id) }
    }
    const ids = r.tracks.map((h) => h.item.id)
    const song = (t: Track, i: number): Row => {
      const al = data.albums[t.albumId]
      const play = () => playList(ids, { kind: 'search', id: typed, label: 'Search' }, { start: i })
      return { key: `s${t.id}`, kind: 'song', title: t.title, sub: `${t.artist}${al ? `, ${al.title}` : ''}`, word: 'Song', pic: { fileId: al?.cover }, len: t.duration ? formatTime(t.duration) : '', go: play, play }
    }
    const all: Record<Kind, Row[]> = { art: r.artists.map((h) => artist(h.item)), alb: r.albums.map((h) => album(h.item)), song: r.tracks.slice(0, 200).map((h, i) => song(h.item, i)), pl: r.playlists.map((h) => list(h.item)) }
    const totals: Record<Kind, number> = { art: r.artists.length, alb: r.albums.length, song: r.tracks.length, pl: r.playlists.length }
    const k = r.top && { artist: 'a', album: 'b', track: 's', playlist: 'p' }[r.top.kind] + r.top.item.id
    const top = k ? (ORDER.flatMap((x) => all[x]).find((x) => x.key === k) ?? null) : null
    return { all, totals, top, total: r.total, near: r.total ? null : suggest(data, typed) }
  }, [open, data, typed, playlists])

  const out = useOutsideResults(open ? typed : '', data)

  // what the arrow keys walk through
  const flat: { act: () => void }[] = []
  const add = (act: () => void) => flat.push({ act }) - 1
  const over = (i: number) => ({ id: `sr${i}`, role: 'option', 'aria-selected': i === at, onMouseMove: () => at !== i && setAt(i) }) as const

  let body: ReactNode = null
  let live = ''
  if (!typed || !data) {
    const jumps: [string, string, () => void][] = [
      ['Liked songs', 'favorite', () => go(playlistHref(LIKED_ID))],
      ['New releases', 'album', () => go(href('new'))],
      ['Start your DJ', 'graphic_eq', () => (djStore.active() ? !playerStore.get().playing && playerStore.toggle() : void startDj(djDefault().type === 'recap' ? 'recap' : 'any', toast))],
      ['Choose genres for your DJ', 'genres', openDjGenres],
    ]
    const line = (label: string, icon: string, act: () => void, forget?: () => void) => {
      const i = add(act)
      return (
        <div key={label + icon} className={cx('sr sj', i === at && 'on')} {...over(i)} onClick={act}>
          <span className="si">
            <Sym name={icon} size={22} />
          </span>
          <span className="el" style={{ flex: 1 }}>
            {label}
          </span>
          {forget && (
            <Ib bare className="sx" fx={null} label={`Remove ${label}`} onClick={(e) => (e.stopPropagation(), forget())}>
              <Sym name="close" size={18} />
            </Ib>
          )}
        </div>
      )
    }
    const recents = recent.slice(0, 5)
    body = (
      <>
        {recents.length > 0 && (
          <>
            <div className="shd">
              <span>Recent</span>
              <button type="button" className="sm" onClick={() => (searchStore.clearRecent(), focus())}>
                Clear all
              </button>
            </div>
            {recents.map((r) => line(r, 'history', () => (type(r), focus()), () => searchStore.forget(r)))}
            <hr />
          </>
        )}
        {jumps.map(([l, i, act]) => line(l, i, () => done(act)))}
      </>
    )
  } else if (found && !found.total && !out.rows.length) {
    live = 'Nothing found'
    if (found.near) add(() => type(found.near!))
    body = (
      <div className="sno">
        <p>{out.busy ? 'Nothing in your library, looking outside it' : `Nothing matches “${q.trim()}”`}</p>
        <div>
          {found.near && (
            <Chip lead onClick={() => (type(found.near!), focus())}>
              Search for {found.near}
            </Chip>
          )}
          <Chip onClick={() => (type(''), focus())}>Clear search</Chip>
        </div>
      </div>
    )
  } else if (found) {
    live = `${found.total + (only ? 0 : out.rows.length)} ${found.total + out.rows.length === 1 ? 'result' : 'results'}`
    const top = only ? null : found.top
    const rest = Object.fromEntries(ORDER.map((k) => [k, found.all[k].filter((r) => r !== top)])) as Record<Kind, Row[]>
    const cap = { ...CAP }
    if (!only) for (const k of ['song', 'pl', 'alb', 'art'] as Kind[]) if (ORDER.reduce((a, y) => a + Math.min(cap[y], rest[y].length), 1) > 8) cap[k]--
    const play = (r: Row) => (e: MouseEvent) => {
      e.stopPropagation()
      done(r.play, r.title)
    }
    const T = top && (() => {
      const act = () => done(top.go, top.title)
      const i = add(act)
      return (
        <div className={cx('stp', i === at && 'on')} {...over(i)} onClick={act}>
          <Thumb pic={top.pic} style={{ borderRadius: top.round ? '50%' : '22%' }} />
          <span style={sx('flex: 1; min-width: 0; line-height: 1.3')}>
            <span className="el" style={sx('font-size: 27px; line-height: 1.2; letter-spacing: -.01em')}>
              <Hit text={top.title} tokens={tokens} />
            </span>
            <span className="el ss">
              {top.word}, {top.sub}
            </span>
          </span>
          <button type="button" className="play" onClick={play(top)} aria-label={`Play ${top.title}`} title={`Play ${top.title}`}>
            <Sym name="play_arrow-fill" size={26} />
          </button>
        </div>
      )
    })()
    body = (
      <>
        {T}
        {(only ? [only] : ORDER)
          .filter((k) => rest[k].length)
          .map((k) => (
            <section key={k} role="group" aria-label={NAMES[k]}>
              <div className="shd">
                {only && (
                  <Ib bare className="sx" fx={null} label="All results" onClick={() => (setOnly(null), setAt(0), focus())}>
                    <Sym name="chevron_left" size={22} />
                  </Ib>
                )}
                <span>{NAMES[k]}</span>
                {!only && rest[k].length > cap[k] && (
                  <button type="button" className="sm" onClick={() => (setOnly(k), setAt(0), focus())}>
                    Show all {found.totals[k].toLocaleString('en-US')}
                  </button>
                )}
              </div>
              {rest[k].slice(0, only ? 200 : cap[k]).map((r) => {
                const act = () => done(r.go, r.title)
                const i = add(act)
                return (
                  <div key={r.key} className={cx('sr', i === at && 'on')} {...over(i)} onClick={act}>
                    <Thumb pic={r.pic} style={{ borderRadius: r.round ? '50%' : '22%' }} />
                    <span style={sx('flex: 1; min-width: 0; line-height: 1.3')}>
                      <span className="el">
                        <Hit text={r.title} tokens={tokens} />
                      </span>
                      <span className="el ss">{r.sub}</span>
                    </span>
                    <span className="sl">{r.len}</span>
                  </div>
                )
              })}
            </section>
          ))}
        {!only && out.rows.length > 0 && (
          <section role="group" aria-label="Not in your library">
            <div className="shd">
              <span>Not in your library</span>
            </div>
            {out.rows.map((r) => {
              const act = () => done(r.go, r.title)
              const i = add(act)
              return (
                <div key={r.key} className={cx('sr', i === at && 'on')} {...over(i)} onClick={act}>
                  <Thumb pic={r.pic} style={{ borderRadius: r.round ? '50%' : '22%' }} />
                  <span style={sx('flex: 1; min-width: 0; line-height: 1.3')}>
                    <span className="el">
                      <Hit text={r.title} tokens={tokens} />
                    </span>
                    <span className="el ss">{r.sub}</span>
                  </span>
                  <span className="sl">{r.len}</span>
                </div>
              )
            })}
          </section>
        )}
      </>
    )
  }

  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!flat.length) return
      const n = (at + (e.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length
      setOpen(true)
      setAt(n)
      requestAnimationFrame(() => document.getElementById(`sr${n}`)?.scrollIntoView({ block: 'nearest' }))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      flat[Math.min(at, flat.length - 1)]?.act()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      if (only) (setOnly(null), setAt(0))
      else if (q) type('')
      else {
        setOpen(false)
        e.currentTarget.blur()
      }
    } else if (e.key === 'Tab') setOpen(false)
  }
  return { q, open, setOpen, show, type, key, body, live, at }
}

function Hit({ text, tokens }: { text: string; tokens: string[] }) {
  return (
    <span className="mm-hit">
      {highlight(text, tokens).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}
    </span>
  )
}

/** The desktop field and its popup. */
export function SearchField() {
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLFormElement>(null)
  const focus = () => input.current?.focus()
  const s = useSearchBox(focus, () => input.current?.blur())
  const { focusTick } = useSearch()
  useEffect(() => {
    if (!searchStore.takeFocus()) return
    input.current?.focus()
    input.current?.select()
  }, [focusTick])
  useOutside(s.open, (el) => !!box.current?.contains(el), () => s.setOpen(false))
  return (
    <form className="sbox" role="search" ref={box} onSubmit={(e) => e.preventDefault()}>
      <label className="pill sfld">
        <Sym name="search" size={22} />
        <input
          ref={input}
          role="combobox"
          aria-label="Search your library"
          aria-expanded={s.open}
          aria-controls="spop"
          aria-activedescendant={s.open ? `sr${s.at}` : undefined}
          aria-autocomplete="list"
          value={s.q}
          onChange={(e) => s.type(e.target.value)}
          onFocus={s.show}
          onClick={s.show}
          onKeyDown={s.key}
          placeholder="Search your library"
          autoComplete="off"
          spellCheck={false}
        />
        {s.q ? (
          <Ib bare className="sx" fx={null} onClick={() => (s.type(''), focus())} label="Clear" >
            <Sym name="close" size={20} />
          </Ib>
        ) : (
          <kbd>Ctrl K</kbd>
        )}
      </label>
      <span className="vh" role="status">
        {s.live}
      </span>
      {s.open && (
        <div className="pill spop" id="spop" role="listbox" aria-label="Results">
          {s.body}
        </div>
      )}
    </form>
  )
}

/** The phone's search screen. */
export function PhoneSearch({ close }: { close: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const focus = () => input.current?.focus()
  const s = useSearchBox(focus, () => {
    input.current?.blur()
    close()
  })
  useEffect(() => {
    s.show()
    focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="sbox psea">
      <form className="pst2" role="search" onSubmit={(e) => e.preventDefault()}>
        <Pb label="Back" icon="arrow_back" onClick={close} />
        <input ref={input} aria-label="Search your library" value={s.q} onChange={(e) => s.type(e.target.value)} onKeyDown={s.key} placeholder="Search your library" autoComplete="off" spellCheck={false} enterKeyHint="search" />
        {s.q && <Pb label="Clear" icon="close" onClick={() => (s.type(''), focus())} />}
      </form>
      <div className="spop" id="spop" role="listbox" aria-label="Results">
        {s.body}
      </div>
    </div>
  )
}

