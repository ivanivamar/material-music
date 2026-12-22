/**
 * Discovery mix page `#/mix/discovery` (Nov 2026): this week's 30 previews of songs you don't have.
 *
 *   ← Home · Made for you
 *   [header: tilted light-leak cover · DISCOVERY · PREVIEWS · REFRESHES MONDAY · Discovery · why ·
 *    30 previews · 15 min · cookie Play]
 *   Shuffle                                    All · From your artists · New artists   ⟳ next Monday 06:00
 *   [list: cover · title · "From X · not in your library" / "New to you · like A and B" ·
 *    Want it · Follow · Not for me · Deezer · 0:30]
 *   Wishlist (n): songs saved with Want it, until they're in the library
 *
 * Rows play from that song (the whole week, in order). Previews never count as plays.
 */
import { useState, type ReactNode } from 'react'
import { Art, Button, Chip, Empty, IconButton, OfflineBanner, SectionTitle, SideHeader, useToast } from '../../components/ui'
import { SongRow } from '../../components/list/SongList'
import { mixArt } from '../home/cards'
import { artistHref, back, href } from '../../shell/routes'
import { isFollowed, isNotForMe, isWished, playDiscovery, setFollowed, setNotForMe, setWished, useDiscovery, wishList, type DiscoveryMix } from '../../state/discovery'
import type { Catalogue } from '../../state/library'
import { playerStore, usePlayer } from '../../state/player'
import { previewId, previewsStore, usePreviewsVersion, type PreviewInfo } from '../../state/previews'
import { useIsPhone } from '../../state/viewport'
import { plural } from '../../state/views'

type Filter = 'all' | 'gap' | 'new'

const fmtNext = (ms: number) => {
  const d = new Date(ms)
  return `${d.toLocaleDateString('en-GB', { weekday: 'long' })} 06:00`
}

export function DiscoveryView({ mix, backBtn }: { c: Catalogue; mix: DiscoveryMix; backBtn: ReactNode }) {
  const phone = useIsPhone()
  const toast = useToast()
  const p = usePlayer()
  useDiscovery()
  usePreviewsVersion()
  const [filter, setFilter] = useState<Filter>('all')
  const active = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === mix.id
  const playing = active && p.playing
  const curId = active ? p.queue[p.index] : null
  const tracks = mix.tracks.filter((t) => !isNotForMe(t.artistDz))
  const shown = filter === 'all' ? tracks : tracks.filter((t) => t.kind === filter)
  const gaps = tracks.filter((t) => t.kind === 'gap').length
  const ids = shown.map((t) => previewId(t.dz))
  const offline = typeof navigator !== 'undefined' && !navigator.onLine

  const start = async (opts: { shuffle?: boolean; startId?: string } = {}) => {
    if (offline) return toast.show({ icon: 'offline', mutedIcon: true, text: 'Previews need the internet.' })
    const ok = await playDiscovery(mix, { ...opts, only: ids })
    if (!ok) toast.show({ icon: 'alert', mutedIcon: true, text: 'Nothing to play here right now.' })
  }
  const playAll = () => (active ? playerStore.toggle() : void start())
  const playFrom = (t: PreviewInfo) => {
    const id = previewId(t.dz)
    if (curId === id) return playerStore.toggle()
    void start({ startId: id })
  }
  const want = (t: PreviewInfo) => {
    const on = !isWished(t.dz)
    setWished(t, on)
    if (on) toast.show({ icon: 'check', text: `‘${t.title}’ is on your wishlist.`, action: { label: 'Undo', onClick: () => setWished(t, false) } })
  }
  const follow = (t: PreviewInfo) => {
    const on = !isFollowed(t.artistDz)
    setFollowed(t, on)
    toast.show({ icon: on ? 'following' : 'check', text: on ? `Following ${t.artist}. Their new releases show up in New releases.` : `Not following ${t.artist}.` })
  }
  const notForMe = (t: PreviewInfo) => {
    setNotForMe(t, true)
    toast.show({ icon: 'check', text: `${t.artist} won’t come up in Discovery again.`, action: { label: 'Undo', onClick: () => setNotForMe(t, false) } })
  }

  const minutes = Math.round((tracks.length * 30) / 60)
  const stats = [plural(tracks.length, 'preview', 'previews'), `${minutes} min`, gaps ? `${gaps} from artists you have` : null].filter(Boolean).join(' · ')
  const header = (
    <SideHeader
      art={<Art {...mixArt(mix)} variant="header" />}
      kicker="Discovery · previews · refreshes Monday"
      title="Discovery"
      meta={mix.why}
      stats={stats}
      facts={[['', `New songs ${fmtNext(mix.week.next)}`]]}
      actions={
        <>
          <IconButton icon={playing ? 'pause' : 'play_arrow'} label={playing ? 'Pause' : 'Play'} variant="play-lg" onClick={playAll} />
          <IconButton icon="shuffle" label="Shuffle" variant="filled" onClick={() => void start({ shuffle: true })} />
        </>
      }
    />
  )
  const main = (
    <>
      <div className="sn-chips">
        <Chip role="radio" selected={filter === 'all'} onClick={() => setFilter('all')}>
          All
        </Chip>
        <Chip role="radio" selected={filter === 'gap'} count={gaps} onClick={() => setFilter('gap')}>
          From your artists
        </Chip>
        <Chip role="radio" selected={filter === 'new'} count={tracks.length - gaps} onClick={() => setFilter('new')}>
          New artists
        </Chip>
      </div>
      {offline && <OfflineBanner />}
      <div className="sn-tracklist" role="list">
        {shown.map((t, i) => (
          <PreviewRow
            key={t.dz}
            t={t}
            i={i}
            phone={phone}
            current={curId === previewId(t.dz)}
            playing={playing}
            wished={isWished(t.dz)}
            followed={isFollowed(t.artistDz)}
            onPlay={() => playFrom(t)}
            onWant={() => want(t)}
            onFollow={() => follow(t)}
            onNotForMe={() => notForMe(t)}
          />
        ))}
      </div>
      <Wishlist phone={phone} />
      <p className="sn-t-caption sn-t-faint">30-second previews · they don’t count as plays</p>
    </>
  )
  void backBtn
  return phone ? (
    <>
      {header}
      {main}
    </>
  ) : (
    <div className="sn-album">
      <div className="sn-album-side">{header}</div>
      <div className="sn-album-main">{main}</div>
    </div>
  )
}

function PreviewRow({ t, i, phone, current, playing, wished, followed, onPlay, onWant, onFollow, onNotForMe }: { t: PreviewInfo; i: number; phone: boolean; current: boolean; playing: boolean; wished: boolean; followed: boolean; onPlay: () => void; onWant: () => void; onFollow: () => void; onNotForMe: () => void }) {
  const sub = t.kind === 'gap' ? (
    <>
      {t.libArtistId ? (
        <a href={artistHref(t.libArtistId)} onClick={(e) => e.stopPropagation()}>
          {t.artist}
        </a>
      ) : (
        t.artist
      )}{' '}
      · not in your library
    </>
  ) : (
    <>
      {t.artist}
      {t.because.length > 0 && ` · like ${t.because.join(' and ')}`}
    </>
  )
  return (
    <SongRow
      phone={phone}
      n={String(i + 1)}
      art={<Art src={t.cover} variant="row" />}
      title={t.title}
      isNew={t.kind === 'new'}
      sub={sub}
      time="0:30"
      current={current}
      playing={playing}
      onPlay={onPlay}
      acts={
        <span className="sn-row-acts">
          <IconButton icon={wished ? 'bookmark_added' : 'bookmark_add'} pressed={wished} label={wished ? 'On your wishlist' : 'Want it'} size="sm" onClick={(e) => (e.stopPropagation(), onWant())} />
          {t.kind === 'new' && <IconButton icon={followed ? 'notifications_active' : 'person_add'} pressed={followed} label={followed ? `Following ${t.artist}` : `Follow ${t.artist}`} size="sm" onClick={(e) => (e.stopPropagation(), onFollow())} />}
          {t.kind === 'new' && !phone && <IconButton icon="thumb_down" label={`Not for me: ${t.artist}`} size="sm" onClick={(e) => (e.stopPropagation(), onNotForMe())} />}
        </span>
      }
    />
  )
}

function Wishlist({ phone }: { phone: boolean }) {
  const toast = useToast()
  const list = wishList()
  if (!list.length) return null
  return (
    <section className="sn-shelf">
      <SectionTitle count={list.length}>Wishlist</SectionTitle>
      <p className="sn-t-body sn-t-muted">Songs to get. They leave the list once they’re in your library.</p>
      <div className="sn-tracklist" role="list">
        {list.map((w) => {
          const pv = previewsStore.get(previewId(w.dz))
          return (
            <SongRow
              key={w.dz}
              phone={phone}
              art={<Art src={w.cover} variant="row" />}
              title={w.title}
              sub={[w.artist, w.album].filter(Boolean).join(' · ')}
              time=""
              end={
                <IconButton
                  icon="close"
                  label="Remove from wishlist"
                  size="sm"
                  onClick={() => {
                    const info = pv ?? { ...w, url: null, urlAt: 0 }
                    setWished(info, false)
                    toast.show({ icon: 'check', text: `Removed ‘${w.title}’ from your wishlist.`, action: { label: 'Undo', onClick: () => setWished(info, true) } })
                  }}
                />
              }
            />
          )
        })}
      </div>
    </section>
  )
}

/** #/mix/discovery before this week's songs are in (building, offline, nothing found). */
export function DiscoveryPending(_: { backBtn: ReactNode }) {
  const d = useDiscovery()
  const text = d.building ? 'Finding new music for this week…' : d.error === 'offline' ? 'Discovery needs the internet to find new music.' : d.error ? 'Couldn’t put Discovery together right now. Try again later.' : 'Finding new music for this week…'
  return (
    <Empty
      icon="explore"
      title={text}
      actions={
        !d.building && (
          <Button variant="outlined" onClick={() => back(href('home'))}>
            Back to Home
          </Button>
        )
      }
    />
  )
}
