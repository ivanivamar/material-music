/**
 * An artist who isn't in the library: their popular songs, albums and similar artists from Deezer, as 30-second
 * previews. One popup with pages (state/guest.ts); a sheet on the phone. There is no player in it: the song's own row
 * shows its preview, and the lead button holds it.
 */
import { Activity, useEffect, useRef, useState } from 'react'
import { formatTime, useToast } from '../components/ui'
import { libraryArtistOf, type DzTopTrack } from '../lib/deezer'
import { byType, kindWord } from '../lib/discography'
import { deezerArtistSearch } from '../lib/songArtists'
import { useFollowToggle } from '../pages/library/ArtistExtras'
import { openExternal } from '../pages/releases/parts'
import { artistHref } from '../shell/routes'
import { useLoad } from '../state/artistExtras'
import { useOnline } from '../state/downloads'
import { isAlbumWished, isWished, useDiscovery } from '../state/discovery'
import { albumOf, byName, discography, guest, popular, similar, songKey, useGuest, type GuestPage } from '../state/guest'
import { useLibrary, type Catalogue } from '../state/library'
import { nowPlayingStore } from '../state/nowPlaying'
import { holdPreview, playPreview, previewList, stopPreview, usePreview } from '../state/preview'
import type { PreviewInfo } from '../state/previews'
import { useReleases } from '../state/releases'
import { Carousel } from './Carousel'
import { FORM_AT } from './Form'
import { Chip, Eq3, Ib, Picture, Sym, cx } from './kit'
import { Popup } from './Popup'
import { isWanted, toggleAlbumWish, toggleWish } from './previewFeedback'
import { artPic } from './pics'

/** Deezer's picture, or the first letter. */
export function Pic({ src, name, round }: { src?: string | null; name: string; round?: boolean }) {
  const [bad, setBad] = useState('')
  return src && src !== bad ? (
    <img className={cx('otl', round && 'rnd')} src={src} alt="" decoding="async" draggable={false} onError={() => setBad(src)} />
  ) : (
    <i className={cx('otl', round && 'rnd')} aria-hidden="true">
      {[...name][0]}
    </i>
  )
}

export function GuestHost() {
  const pages = useGuest()
  const c = useLibrary().data
  const page = pages.at(-1)
  if (!page || !c) return null
  return (
    <Popup label={page.album?.t ?? page.artist.name} scrim className="dsheet outp" onClose={guest.close} onBack={pages.length > 1 ? guest.back : undefined} style={{ ...FORM_AT, width: 760, maxHeight: 'min(860px, calc(100% - 236px))' }}>
      {/* the pages before stay, hidden and with their effects off, so going back finds them as they were: scroll, rows, Show all */}
      {pages.map((p, i) => (
        <Activity key={`${i}:${p.artist.id ?? p.artist.name}:${p.album?.id ?? ''}`} mode={p === page ? 'visible' : 'hidden'}>
          <Page c={c} page={p} before={pages[i - 1]} />
        </Activity>
      ))}
    </Popup>
  )
}

function Page({ c, page, before }: { c: Catalogue; page: GuestPage; before?: GuestPage }) {
  const { album, song } = page
  const online = useOnline()
  const [again, setAgain] = useState(0)
  const [all, setAll] = useState(false)
  const pv = usePreview()
  const fol = useFollowToggle()
  const { doc } = useReleases()
  const toast = useToast()
  useDiscovery()

  const who = useLoad(page.artist.id || !online ? null : `who:${page.artist.name}:${again}`, () => byName(page.artist.name))
  const id = page.artist.id ?? (who.state === 'ok' ? who.value.id : 0)
  const disco = useLoad(id && online ? `d:${id}:${again}` : null, () => discography(id))
  const top = useLoad(id && online && !album ? `t:${id}:${again}` : null, () => popular(id))
  const full = useLoad(album && online ? `a:${album.id}:${again}` : null, () => albumOf(album!.id))
  const like = useLoad(id && online && !album ? `s:${id}:${again}` : null, () => similar(id))

  const d = disco.state === 'ok' ? disco.value : null
  const name = d?.name ?? (who.state === 'ok' ? who.value.name : page.artist.name)
  const picture = d?.picture ?? page.artist.picture ?? (who.state === 'ok' ? who.value.picture : null)
  const main = album ? full : top
  let songs: DzTopTrack[] = main.state !== 'ok' ? (song ? [song] : []) : 'tracks' in main.value ? main.value.tracks : main.value
  // the one it was opened with is first, or it could be playing out of sight
  if (song) songs = [song, ...songs.filter((t) => t.id !== song.id)]
  const line = songs.filter((t) => t.p).map((t) => ({ key: songKey(t), url: t.p! }))
  const on = !!pv.key && line.some((s) => s.key === pv.key)
  const done = main.state === 'ok'

  // the previews go on through this page's songs; one whose song isn't here stops, so nothing plays unseen
  const key = line.map((s) => s.key).join()
  const now = useRef(line)
  useEffect(() => {
    now.current = line
  })
  useEffect(() => {
    if (!done) return
    if (pv.key && !now.current.some((s) => s.key === pv.key)) stopPreview()
    else previewList(now.current)
    // only when the page's songs arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, key])

  const press = (t: DzTopTrack) => (pv.key === songKey(t) ? holdPreview() : t.p && playPreview(songKey(t), t.p, line))
  const lead = () => (on ? holdPreview() : line[0] && playPreview(line[0].key, line[0].url, line))
  const followed = !!doc.follow[`dz:${id}`]?.[0]
  const wait = !id ? who.state === 'loading' : main.state === 'loading'
  const nobody = !!page.artist.name && !page.artist.id && who.state === 'none'
  const failed = !online || nobody || (!wait && !songs.length)
  const f = full.state === 'ok' ? full.value : null
  const facts = f ? [kindWord(f), f.date.slice(0, 4), `${f.tracks.length} ${f.tracks.length === 1 ? 'song' : 'songs'}`, `${Math.round(f.tracks.reduce((s, t) => s + (t.d ?? 0), 0) / 60)} min`].filter(Boolean).join(', ') : ''
  // a release of one song is that song
  const only = f?.tracks.length === 1 ? infoOf(f.tracks[0]) : null
  const wanted = !!album && (isAlbumWished(album.id) || (!!only && isWished(only.dz)))
  const want = () => {
    if (only && !isAlbumWished(only.albumDz)) toggleWish(toast, only)
    else if (f) toggleAlbumWish(toast, { dz: f.id, title: f.t, artist: name, artistDz: id, cover: f.cover, tracks: f.tracks.map((t) => t.t), link: f.link })
  }
  const buttons = (
    <>
      <Chip lead disabled={!line.length} onClick={lead}>
        <Sym name={on && !pv.paused ? 'pause-fill' : 'play_arrow-fill'} size={22} />
        {on && !pv.paused ? 'Pause' : 'Play previews'}
      </Chip>
      {!album && id > 0 && (
        <Chip onClick={() => fol.follow({ id, name }, d?.albums.map((a) => a.t).slice(0, 40) ?? [], !followed)} aria-label={`${followed ? 'Unfollow' : 'Follow'} ${name}`} aria-pressed={followed}>
          {followed ? 'Following' : 'Follow'}
        </Chip>
      )}
      {album && (
        <Chip data-fx="pop" disabled={!f} onClick={want} aria-pressed={wanted} aria-label={`${wanted ? 'Remove from your wishlist, ' : 'Want it, '}${album.t}`}>
          <Sym name={wanted ? 'bookmark_added-fill' : 'bookmark_add'} size={22} />
          {wanted ? 'Wanted' : 'Want it'}
        </Chip>
      )}
    </>
  )
  const toArtist = () => {
    const own = libraryArtistOf(c, { id, name })
    if (!own) return toPage()
    guest.close()
    nowPlayingStore.closeAndGo(artistHref(own))
  }
  const toPage = () => (before && !before.album && (before.artist.id === id || before.artist.name === name) ? guest.back() : guest.open({ id, name, picture }))
  const shown = album || all ? songs : songs.slice(0, 5)
  const rows = !album && d ? byType(d.albums) : []
  const near = like.state === 'ok' ? like.value.slice(0, 12) : []

  return (
    <>
      <div className="otn">
        {before && <Ib label={`Back to ${before.album?.t ?? before.artist.name}`} icon="arrow_back" onClick={guest.back} />}
        <span />
        <Ib label="Open in Deezer" icon="open_in_new" size={22} fx={null} onClick={() => openExternal(album ? (f?.link ?? `https://www.deezer.com/album/${album.id}`) : id ? `https://www.deezer.com/artist/${id}` : deezerArtistSearch(name))} />
        <Ib label="Close" icon="close" onClick={guest.close} />
      </div>
      <div className="otb">
        <header className="oth">
          {album ? <Pic src={f?.cover ?? album.cover} name={album.t} /> : <Pic src={picture} name={name} round />}
          <div>
            <h2>{album?.t ?? name}</h2>
            {album && (
              <p>
                <button type="button" className="arl" onClick={toArtist}>
                  {name}
                </button>
              </p>
            )}
            <p className="ots">{album ? facts || '\u00a0' : 'Not in your library'}</p>
            {!failed && <div className="oac">{buttons}</div>}
          </div>
        </header>
        {!failed && <div className="oab">{buttons}</div>}

        {failed ? (
          <div className="ono" role="status">
            <p>{!online ? 'You’re offline' : nobody ? `Deezer has no artist called ${name}` : 'No previews here right now'}</p>
            {online && !nobody && <Chip onClick={() => setAgain((n) => n + 1)}>Try again</Chip>}
          </div>
        ) : (
          <>
            {!album && (
              <div className="ohd">
                <h3>Popular</h3>
                {songs.length > 5 && (
                  <button type="button" className="ib txb" onClick={() => setAll(!all)}>
                    {all ? 'Show less' : `Show all ${songs.length}`}
                  </button>
                )}
              </div>
            )}
            <div className="orw" aria-busy={wait || undefined}>
              {shown.map((t, i) => (
                <Song key={t.id} t={t} n={i + 1} cover={!album} keep={!album || !wanted} cur={pv.key === songKey(t)} playing={pv.key === songKey(t) && !pv.paused} at={pv.progress} onPlay={() => press(t)} onAlbum={() => guest.openAlbum({ id, name, picture }, { id: t.al.id, t: t.al.t, cover: t.al.c })} />
              ))}
              {wait && Array.from({ length: Math.max(0, 5 - shown.length) }, (_, i) => <div key={i} className="orow owt" aria-hidden="true" />)}
            </div>
            {rows.map((r) => (
              <section key={r.title} aria-label={r.title}>
                <div className="ohd">
                  <h3>
                    {r.title} <small>{r.list.length}</small>
                  </h3>
                </div>
                <Carousel className="oal">
                  {r.list.map((a) => (
                    <button key={a.id} type="button" className="oa" onClick={() => guest.openAlbum({ id, name, picture }, a)}>
                      <Pic src={a.cover} name={a.t} />
                      <span className="oat">{a.t}</span>
                      <span className="mm-1 ss">{[r.live && a.type !== 'album' ? kindWord(a) : '', a.date.slice(0, 4)].filter(Boolean).join(', ')}</span>
                    </button>
                  ))}
                </Carousel>
              </section>
            ))}
            {!album && near.length > 0 && (
              <>
                <div className="ohd">
                  <h3>Fans also like</h3>
                </div>
                <Carousel className="oal osm">
                  {near.map((a) => {
                    const own = libraryArtistOf(c, a)
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className="oa"
                        onClick={() => {
                          if (!own) return guest.open(a)
                          guest.close()
                          nowPlayingStore.closeAndGo(artistHref(own))
                        }}
                      >
                        {own ? <Picture pic={artPic(c, c.artists[own])} r="50%" className="otl rnd" /> : <Pic src={a.picture} name={a.name} round />}
                        <span className="mm-1">{own ? c.artists[own].name : a.name}</span>
                        {own && <span className="mm-1 ss">In your library</span>}
                      </button>
                    )
                  })}
                </Carousel>
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}

const infoOf = (t: DzTopTrack): PreviewInfo => ({ dz: t.id, title: t.t, artist: t.ar.n, artistDz: t.ar.id, album: t.al.t, albumDz: t.al.id, cover: t.al.c, url: t.p, urlAt: 0, kind: 'new', because: [], link: t.link, duration: 30 })

/** `keep`: with its own bookmark (not on the page of a wanted album) */
function Song({ t, n, cover, keep, cur, playing, at, onPlay, onAlbum }: { t: DzTopTrack; n: number; cover: boolean; keep: boolean; cur: boolean; playing: boolean; at: number; onPlay: () => void; onAlbum: () => void }) {
  const toast = useToast()
  useDiscovery()
  const info = infoOf(t)
  const want = isWanted(info)
  const wish = want ? `Remove from your wishlist, ${t.t}` : `Want it, ${t.t}`
  return (
    <div className={cx('srow orow', cur && 'cur', !t.p && 'gone')}>
      <button type="button" className="sgo" disabled={!t.p} onClick={onPlay} aria-label={t.p ? `${playing ? 'Pause' : 'Preview'} ${t.t}` : `${t.t}, no preview`} />
      {cur && (
        <span className="obar" aria-hidden="true">
          <b style={{ width: `${(at * 100).toFixed(1)}%` }} />
        </span>
      )}
      <span className="sn">
        {playing ? (
          <Eq3 />
        ) : (
          <>
            <span className="num">{n}</span>
            {t.p && (
              <span className="tri">
                <Sym name="play_arrow-fill" size={22} />
              </span>
            )}
          </>
        )}
      </span>
      {cover && <Pic src={t.al.c} name={t.al.t || t.t} />}
      <span className="otx">
        <span className="mm-1 st">{t.t}</span>
        {cover && t.al.id > 0 && (
          <span className="mm-1 ss">
            <button type="button" className="rlk" onClick={onAlbum}>
              {t.al.t}
            </button>
          </span>
        )}
      </span>
      {keep && (
        <Ib bare className="obm" fx="pop" label={wish} on={want} onClick={() => toggleWish(toast, info)} style={{ color: want ? 'var(--blue)' : undefined }}>
          <Sym name={want ? 'bookmark_added-fill' : 'bookmark_add'} size={22} />
        </Ib>
      )}
      <span className="oln">{cur ? formatTime(at * 30) : t.d ? formatTime(t.d) : ''}</span>
    </div>
  )
}
