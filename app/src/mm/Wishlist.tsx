/**
 * The wishlist, a popup of Releases: whole albums as covers, then the songs wanted on their own, newest first.
 * An album's play button previews its songs one after another; a song's row previews that song.
 */
import { useEffect, useRef, useState } from 'react'
import { formatTime, useToast } from '../components/ui'
import { libraryArtistOf } from '../lib/deezer'
import { openExternal } from '../pages/releases/parts'
import { artistHref } from '../shell/routes'
import { DISC_ID, isAlbumWished, isWished, setAlbumWished, setWished, useDiscovery, wishAlbums, wishList, type WishAlbum } from '../state/discovery'
import { albumOf, guest, songKey, type GuestArtist } from '../state/guest'
import type { Catalogue } from '../state/library'
import { nowPlayingStore } from '../state/nowPlaying'
import { holdPreview, playPreview, stopPreview, usePreview } from '../state/preview'
import { previewId, previewsStore, refreshPreviews } from '../state/previews'
import { Carousel } from './Carousel'
import { Pic } from './GuestPopup'
import { Chip, Eq3, Ib, Sym, cx, sx } from './kit'
import { Popup } from './Popup'

type WishSong = ReturnType<typeof wishList>[number]
const songs = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`

/** A name that is a link inside a line of text (a real button would cut the line whole). Not on the phone: a finger would hit it by mistake. */
const Lk = ({ onClick, children }: { onClick: () => void; children: string }) => (
  <span role="link" tabIndex={0} className="rlk" onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()}>
    {children}
  </span>
)

export function Wishlist({ c, onClose }: { c: Catalogue; onClose: () => void }) {
  const toast = useToast()
  const pv = usePreview()
  useDiscovery()
  const albums = wishAlbums()
  const list = wishList()
  /** the previews of each album played here */
  const [keys, setKeys] = useState<Record<number, string[]>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const asked = useRef<string | null>(null)
  useEffect(
    () => () => {
      asked.current = null
      stopPreview()
    },
    [],
  )

  const load = async (id: string, name: string, go: () => Promise<boolean>) => {
    asked.current = id
    setBusy(id)
    const ok = await go().catch(() => false)
    if (asked.current !== id) return
    asked.current = null
    setBusy(null)
    if (!ok) toast.show({ text: navigator.onLine ? `There’s no preview of ${name} right now` : 'Previews need the internet' })
  }
  const playAlbum = (a: WishAlbum) =>
    load(`al:${a.dz}`, a.title, async () => {
      const line = ((await albumOf(a.dz))?.tracks ?? []).filter((t) => t.p).map((t) => ({ key: songKey(t), url: t.p! }))
      if (!line.length) return false
      if (asked.current !== `al:${a.dz}`) return true
      setKeys((k) => ({ ...k, [a.dz]: line.map((s) => s.key) }))
      playPreview(line[0].key, line[0].url, line)
      return true
    })
  const playSong = (s: WishSong) =>
    load(`dz:${s.dz}`, s.title, async () => {
      const id = previewId(s.dz)
      if (!previewsStore.get(id)) previewsStore.put([{ ...s, url: null, urlAt: 0 }])
      await refreshPreviews([id])
      const url = previewsStore.get(id)?.url
      if (!url) return false
      if (asked.current === `dz:${s.dz}`) playPreview(`dz:${s.dz}`, url)
      return true
    })

  const own = (a: GuestArtist & { id: number }) => libraryArtistOf(c, a)
  const toArtist = (a: GuestArtist & { id: number }) => {
    const mine = own(a)
    if (!mine) return guest.open(a)
    onClose()
    nowPlayingStore.closeAndGo(artistHref(mine))
  }
  const toAlbum = (a: GuestArtist & { id: number }, album: { id: number; t: string; cover: string | null }) => guest.openAlbum(a, album, !!own(a))
  const off = (title: string, undo: () => void) => toast.show({ text: `${title} is off your wishlist`, action: { label: 'Undo', onClick: undo } })
  const dropAlbum = (a: WishAlbum, cur: boolean) => {
    if (cur) stopPreview()
    const { kind: _k, at: _a, ...rest } = a
    setAlbumWished(rest, false)
    off(a.title, () => !isAlbumWished(a.dz) && setAlbumWished(rest, true))
  }
  const dropSong = (s: WishSong, cur: boolean) => {
    if (cur) stopPreview()
    const { at: _a, ...rest } = s
    const info = { ...rest, url: null, urlAt: 0 }
    setWished(info, false)
    off(s.title, () => !isWished(s.dz) && setWished(info, true))
  }
  const sub = [albums.length && `${albums.length} ${albums.length === 1 ? 'album' : 'albums'}`, list.length && songs(list.length)].filter(Boolean).join(' and ')

  return (
    <Popup label="Wishlist" className="wish" onClose={onClose} style={{ zIndex: 4, top: 206, right: 'max(56px, calc(50% - 874px))', bottom: 'auto', width: 520, height: 'auto', maxHeight: 'min(760px, calc(100% - 340px))', transformOrigin: '55% 0' }}>
      <header style={sx('display: flex; align-items: center; padding: 14px 14px 0 26px')}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={sx('margin: 0; font-size: 22px; font-weight: 400')}>Wishlist</h2>
          <p role="status" style={sx('margin: 2px 0 0; color: var(--q); font-size: 15px')}>
            {sub}
          </p>
        </div>
        <Ib label="Close" icon="close" onClick={onClose} />
      </header>
      {!albums.length && !list.length ? (
        <div className="ono">
          <p>Nothing here yet</p>
          <p className="wft">Press Want it on a song in Discovery, or on a song or album of an artist you don’t have.</p>
          <Chip
            onClick={() => {
              onClose()
              nowPlayingStore.closeAndGo(`#/mix/${DISC_ID}`)
            }}
          >
            Open Discovery
          </Chip>
        </div>
      ) : (
        <div className="wls">
          {albums.length > 0 && (
            <>
              <h3 className="wh3">Albums</h3>
              <Carousel className="oal wal">
                {albums.map((a) => {
                  const cur = !!pv.key && !!keys[a.dz]?.includes(pv.key)
                  const on = cur && !pv.paused
                  const who = { id: a.artistDz, name: a.artist }
                  return (
                    <div key={a.dz} className={cx('wac', cur && 'cur')}>
                      <button type="button" className="wag" onClick={() => toAlbum(who, { id: a.dz, t: a.title, cover: a.cover })}>
                        <Pic src={a.cover} name={a.title} />
                        {cur && (
                          <span className="wab" aria-hidden="true">
                            <b style={{ width: `${(pv.progress * 100).toFixed(1)}%` }} />
                          </span>
                        )}
                        <span className="oat">{a.title}</span>
                      </button>
                      <span className="mm-1 ss">
                        <Lk onClick={() => toArtist(who)}>{a.artist}</Lk>
                      </span>
                      <span className="mm-1 ss">{songs(a.tracks.length)}</span>
                      <button type="button" className="wax" onClick={() => dropAlbum(a, cur)} aria-label={`Remove ${a.title} from your wishlist`} title="Remove from your wishlist">
                        <Sym name="close" size={20} />
                      </button>
                      <button type="button" className="wap" data-fx="pop" onClick={() => (cur ? holdPreview() : void playAlbum(a))} aria-busy={busy === `al:${a.dz}`} aria-label={`${on ? 'Pause' : 'Preview'} ${a.title}`}>
                        <Sym name={on ? 'pause-fill' : 'play_arrow-fill'} size={26} />
                      </button>
                    </div>
                  )
                })}
              </Carousel>
            </>
          )}
          {list.length > 0 && (
            <>
              <h3 className="wh3">Songs</h3>
              {list.map((s) => {
                const cur = pv.key === `dz:${s.dz}`
                const on = cur && !pv.paused
                const who = { id: s.artistDz, name: s.artist }
                return (
                  <div key={s.dz} className={cx('srow orow wrow', cur && 'cur')} aria-busy={busy === `dz:${s.dz}` || undefined}>
                    <button type="button" className="sgo" onClick={() => (cur ? holdPreview() : void playSong(s))} aria-label={`${on ? 'Pause' : 'Preview'} ${s.title}`} />
                    {cur && (
                      <span className="obar" aria-hidden="true">
                        <b style={{ width: `${(pv.progress * 100).toFixed(1)}%` }} />
                      </span>
                    )}
                    <span className="wcv">
                      <Pic src={s.cover} name={s.album || s.title} />
                      <span className="wpm">{on ? <Eq3 /> : <Sym name="play_arrow-fill" size={24} />}</span>
                    </span>
                    <span className="otx">
                      <span className="mm-1 st">{s.title}</span>
                      <span className="mm-1 ss">
                        <Lk onClick={() => toArtist(who)}>{s.artist}</Lk>
                        {s.album && s.albumDz > 0 && (
                          <>
                            {', '}
                            <Lk onClick={() => toAlbum(who, { id: s.albumDz, t: s.album, cover: s.cover })}>{s.album}</Lk>
                          </>
                        )}
                      </span>
                    </span>
                    <span className="oln">{cur ? formatTime(pv.progress * 30) : '0:30'}</span>
                    <Ib bare className="wib" fx={null} label={`Open ${s.title} in Deezer`} icon="open_in_new" size={21} onClick={() => openExternal(s.link ?? `https://www.deezer.com/track/${s.dz}`)} />
                    <Ib bare className="wib" fx={null} label={`Remove ${s.title} from your wishlist`} icon="close" size={22} onClick={() => dropSong(s, cur)} />
                  </div>
                )
              })}
            </>
          )}
          <p className="wft">Songs and albums leave by themselves once they’re in your library.</p>
        </div>
      )}
    </Popup>
  )
}
