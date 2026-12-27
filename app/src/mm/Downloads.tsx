/** Downloads (the Android app): what is on the phone, what is on its way, and why it waits. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '../components/ui'
import { actions } from '../actions/actions'
import { useNowPlaying } from '../pages/library/playback'
import { albumHref, artistHref, go, href, playlistHref } from '../shell/routes'
import { downloadItems, inLine, type DownloadItem } from '../state/downloadItems'
import { downloadsStore, libraryBytes, useDownloadProgress, useDownloads, waitingFor } from '../state/downloads'
import { useLibrary, type Catalogue } from '../state/library'
import { usePlaylists } from '../state/playlists'
import { sessionStore } from '../state/session'
import { useIsPhone } from '../state/viewport'
import { fmtBytes } from '../state/views'
import { itemPic, itemSub, removeDownload } from './downloadParts'
import { Chip, Eq3, Ib, Pb, Picture, Sym, cx, sx } from './kit'
import { Blank } from './pageParts'
import { SortChip, albumsN, and, songsN } from './rows'
import { StorageBar } from './StorageBar'
import { Wavy } from './Wavy'

type Order = 'new' | 'big' | 'az'
const ORDERS: { value: Order; label: string }[] = [
  { value: 'new', label: 'Newest' },
  { value: 'big', label: 'Largest' },
  { value: 'az', label: 'A to Z' },
]
const some = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`

/** Bytes a second, smoothed. */
function useSpeed(id: string | null, bytes: number): number | null {
  const last = useRef<{ id: string; t: number; b: number } | null>(null)
  const [speed, setSpeed] = useState<number | null>(null)
  useEffect(() => {
    const now = performance.now()
    const was = last.current
    if (!id) last.current = null
    else if (!was || was.id !== id || bytes < was.b) last.current = { id, t: now, b: bytes }
    else if (now - was.t >= 1500) {
      const v = ((bytes - was.b) / (now - was.t)) * 1000
      setSpeed((s) => (s === null ? v : (s + v) / 2))
      last.current = { id, t: now, b: bytes }
    }
  }, [id, bytes])
  return id ? speed : null
}

/* ── On its way ─────────────────────────────────────── */

function Coming({ it, c, first, why }: { it: DownloadItem; c: Catalogue; first: boolean; why: ReturnType<typeof waitingFor> }) {
  const toast = useToast()
  const cur = useDownloadProgress()
  const now = first && cur && it.files.includes(cur.id) ? cur : null
  const got = Math.min(it.bytes, it.bytesDone + (now?.bytes ?? 0))
  const pct = it.bytes ? (got / it.bytes) * 100 : 0
  const run = first && !why
  const speed = useSpeed(run && now ? it.key : null, got)
  const bar = first && (pct > 0 || run)
  const text = it.broken
    ? `${some(it.failed, 'song')} didn’t download`
    : run
      ? `Song ${Math.min(it.tracks.length, it.done + 1).toLocaleString('en-US')} of ${it.tracks.length.toLocaleString('en-US')}${speed ? `, ${(speed / 1e6).toFixed(1)} MB/s` : ''}`
      : first && why === 'paused'
        ? 'Paused'
        : `Waiting, ${fmtBytes(it.bytes - it.bytesDone)}`
  return (
    <div className={cx('sro dwq', !run && 'off')}>
      <div className="srb">
        <span className={cx('hcv', it.kind === 'all' && 'dwl')}>{it.kind === 'all' ? <Sym name="library_music" size={26} /> : <Picture pic={itemPic(c, it)} r={it.kind === 'artist' ? '50%' : '14px'} />}</span>
        <span className="stx">
          <span className="el">{it.title}</span>
          <small>{text}</small>
        </span>
        {bar && <span className="dwp">{Math.floor(pct)}%</span>}
        <Ib bare className="hib" label={`Cancel ${it.title}`} icon="close" size={22} onClick={() => removeDownload(toast, it)} />
      </div>
      {it.broken && (
        <div className="dwa">
          <Chip onClick={() => downloadsStore.retryFailed()}>Try again</Chip>
        </div>
      )}
      {bar && (
        <div className="dww">
          <Wavy pct={pct} run={run} plain />
        </div>
      )}
    </div>
  )
}

function Notice({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="sro dwn" role="status">
      <div className="srb">
        <span className="dwi">
          <Sym name={icon} />
        </span>
        <span className="stx">
          <span>{title}</span>
          <small>{text}</small>
        </span>
      </div>
      {children && <div className="dwa">{children}</div>}
    </div>
  )
}

/* ── On this phone ──────────────────────────────────── */

const hrefOf = (it: DownloadItem, c: Catalogue) => (it.kind === 'playlist' ? playlistHref(it.id) : it.kind === 'artist' ? artistHref(it.id) : albumHref(it.kind === 'track' ? c.tracks[it.id].albumId : it.id))

function Here({ it, c, now }: { it: DownloadItem; c: Catalogue; now: string | null }) {
  const word = it.kind === 'playlist' ? 'playlist' : it.kind === 'artist' ? 'artist' : 'album'
  return (
    <div className="srow psr">
      <button type="button" className="sgo" onClick={() => go(hrefOf(it, c))} aria-label={`Open ${word}, ${it.title}`} />
      <span className="pcv">
        <Picture pic={itemPic(c, it)} r={it.kind === 'artist' ? '50%' : '13px'} />
        {now && (it.kind === 'album' ? c.tracks[now]?.albumId === it.id : it.kind === 'track' && it.id === now) && (
          <i>
            <Eq3 />
          </i>
        )}
      </span>
      <span className="ptx">
        <span className="el st">{it.title}</span>
        <span className="el ss">{itemSub(it)}</span>
      </span>
      <span className="dwz">
        {it.original && <b>Original</b>}
        {fmtBytes(it.bytesDone)}
      </span>
      <Pb label={`More for ${it.title}`} icon="more_vert" size={22} aria-haspopup="menu" onClick={(e) => actions.menu({ kind: 'download', key: it.key }, e.currentTarget)} />
    </div>
  )
}

/* ── The page ───────────────────────────────────────── */

export function Downloads() {
  const s = useDownloads()
  const { data: c } = useLibrary()
  const lists = usePlaylists()
  const phone = useIsPhone()
  const toast = useToast()
  const now = useNowPlaying()
  const [order, setOrder] = useState<Order>('new')
  const [max, setMax] = useState(40)
  const end = useRef<HTMLSpanElement>(null)
  const here = useRef<HTMLElement>(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `lists`: a playlist's name, cover or songs changed
  const items = useMemo(() => (c ? downloadItems(s, c) : []), [s, c, lists])
  const cur = useDownloadProgress()

  const have = useMemo(() => {
    const l = items.filter((x) => x.complete)
    return l.sort((a, b) => (order === 'big' ? b.bytesDone - a.bytesDone : order === 'az' ? a.title.localeCompare(b.title) : b.at - a.at))
  }, [items, order])
  const more = have.length > max
  useEffect(() => {
    if (!more || !end.current) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setMax((m) => m + 40), { rootMargin: '900px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [more, max])

  if (!s.available) return <Blank title="Downloads are on the phone" text="Open Material Music on your Android phone to keep music on it" />
  if (!c || !s.native) return null

  const n = s.native
  const line = inLine(items)
  const why = waitingFor(s)
  const getting = (cur && line.find((x) => !x.broken && x.files.includes(cur.id) && !s.stored.has(cur.id))) ?? line.find((x) => !x.broken)
  const all = s.prefs.pins.some((p) => p.kind === 'all')
  const kind = (k: DownloadItem['kind']) => have.filter((x) => x.kind === k).length
  const kinds = [kind('album') ? albumsN(kind('album')) : '', kind('artist') ? some(kind('artist'), 'artist') : '', kind('playlist') ? some(kind('playlist'), 'playlist') : '', kind('track') ? songsN(kind('track')) : ''].filter(Boolean)
  const size = libraryBytes(c, s.prefs)
  const everything = () => {
    const room = n.free + n.used
    if (size > room) return void toast.show({ text: `It doesn’t fit: it needs ${fmtBytes(size)}, and there is room for ${fmtBytes(room)}` })
    const before = s.prefs
    downloadsStore.pin('all', '*')
    toast.show({ text: why === 'wifi' || (s.prefs.wifiOnly && n.network !== 'wifi') ? 'Your whole library downloads on Wi-Fi' : 'Downloading your whole library', action: { label: 'Undo', onClick: () => downloadsStore.restore(before) } })
  }
  const largest = () => {
    setOrder('big')
    const main = document.getElementById('main')
    if (main && here.current) main.scrollTo({ top: main.scrollTop + here.current.getBoundingClientRect().top - main.getBoundingClientRect().top - 84, behavior: 'smooth' })
  }

  const sum = have.length ? `${and(kinds)}, ${fmtBytes(n.used)}` : line.length ? 'The first ones are on their way' : 'Music to play without a connection'
  const body = (
    <>
      <header className="phd">
        <div style={sx('flex: 1; min-width: 0')}>
          <h1>Downloads</h1>
          <p role="status">{sum}</p>
        </div>
        <Pb label="Download settings" icon="settings" onClick={() => go('#/settings?downloads')} />
      </header>
      {have.length > 0 && n.total > 0 && (
        <div className="dwb">
          <StorageBar used={n.used} free={n.free} total={n.total} />
        </div>
      )}
      {line.length > 0 && (
        <section className="psec">
          <div className="psh">
            <h2>Downloading</h2>
            {getting && (!why || why === 'paused') && (
              <button type="button" className="plk" onClick={() => downloadsStore.setPaused(!n.paused)}>
                {n.paused ? 'Resume' : 'Pause'}
              </button>
            )}
          </div>
          <div className="sgr">
            {why === 'wifi' && (
              <Notice icon="wifi" title="Waiting for Wi-Fi" text="Downloads carry on by themselves when you’re back on it.">
                <Chip lead onClick={() => downloadsStore.useMobileOnce()}>
                  Use mobile data this time
                </Chip>
              </Notice>
            )}
            {why === 'connection' && <Notice icon="cloud_off" title="No connection" text="Downloads carry on by themselves when you’re back online." />}
            {why === 'space' && (
              <Notice icon="sd_card_alert" title="This phone is full" text="Remove something you don’t need and the rest carries on.">
                {have.length > 1 && (
                  <Chip lead onClick={largest}>
                    Show the largest first
                  </Chip>
                )}
              </Notice>
            )}
            {why === 'signin' && (
              <Notice icon="person" title="Your sign-in has ended" text="Sign in again and the downloads carry on.">
                <Chip lead onClick={() => void sessionStore.signIn()}>
                  Sign in
                </Chip>
              </Notice>
            )}
            {line.slice(0, 30).map((it) => (
              <Coming key={it.key} it={it} c={c} first={it === getting} why={why} />
            ))}
          </div>
          {line.length > 30 && <p className="pend">And {(line.length - 30).toLocaleString('en-US')} more</p>}
        </section>
      )}
      {have.length > 0 && (
        <section className="psec" ref={here}>
          <div className="psh">
            <h2>On this phone</h2>
            <SortChip label="Sort by" value={order} options={ORDERS} onChange={setOrder} style={sx('min-height: 44px; padding: 0 16px 0 12px; border-radius: 22px')} />
          </div>
          {have.slice(0, max).map((it) => (
            <Here key={it.key} it={it} c={c} now={now.playing ? now.id : null} />
          ))}
          {more && <span ref={end} aria-hidden="true" style={{ display: 'block', height: 1 }} />}
          {!all && why !== 'space' && !more && (
            <div className="dwe">
              <Chip onClick={everything}>
                <Sym name="download" size={22} />
                Download the whole library, {fmtBytes(size)}
              </Chip>
            </div>
          )}
        </section>
      )}
      {!have.length && !line.length && (
        <div className="gem_">
          <Sym name="download" size={56} />
          <h2>Nothing on this phone yet</h2>
          <p>Download an album, artist or playlist to play it without a connection.</p>
          <div>
            <Chip lead onClick={() => go(href('library'))}>
              Go to Library
            </Chip>
            <Chip onClick={everything}>Everything, {fmtBytes(size)}</Chip>
          </div>
        </div>
      )}
    </>
  )
  // a phone on its side gets the desktop layout: the same page, no wider than it reads well
  return phone ? <div className="ppg dw">{body}</div> : <div className="stream dw dw-wide">{body}</div>
}
