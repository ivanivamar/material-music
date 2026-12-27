/**
 * Context menus (DS useMore / Menu boards): every more button and right-click (long-press on the phone)
 * opens the menu for what it's on. Desktop: a menu at the button (or at the pointer for a right-click) with
 * the item on top, three quick actions, then the rest; Add to playlist (and Download quality) open a side
 * menu. Phone: the same as a bottom sheet; a side menu replaces the list, with a back row.
 *
 * Kinds: song, album, playlist, smart, liked, artist, mix, player (the song playing). Song and album
 * menus have Details and Edit info (actions/EditInfo.tsx); an artist's About is the same details dialog. No pinning, sleep timer or equalizer.
 *
 * Mounted once by AppShell, outside the inert shell layer. Also renders the action dialogs.
 */
import { box, px, winH, winW } from '../design/scale'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { artistPicker } from '../components/ArtistPicker'
import { songArtists } from '../lib/songArtists'
import { Art, Button, Facts, Skeleton, qualityLabel, useToast, type ArtProps } from '../components/ui'
import { Icon, type IconName } from '../design/icons'
import { registerBack } from '../native/backButton'
import { albumTrackIds, artistTrackIds, playList } from '../pages/library/playback'
import { albumHref, artistHref, go, href, playlistHref } from '../shell/routes'
import { downloadItems } from '../state/downloadItems'
import { downloadsStore, playlistOffline, trackOffline, useDownloads } from '../state/downloads'
import { useLibrary, type Artist, type Catalogue } from '../state/library'
import { downloadM3u, playlistInfo, playlistsWith } from '../state/playlistViews'
import { LIKED_ID, usePlaylists, type Playlist } from '../state/playlists'
import { useLikedIndex } from '../state/likes'
import { useIsPhone } from '../state/viewport'
import { albumInfos, artistInfos, fmtAdded, fmtBytes, fmtTotal } from '../state/views'
import { actions, useActions, type ActionTarget, type DetailsTarget } from './actions'
import { EditPlaylist, NewPlaylist } from '../mm/PlaylistForm'
import { InfoPopup } from '../mm/Form'
import { EditAlbum, EditSong } from '../mm/InfoForm'
import { RemovePopup } from '../mm/RemoveForm'
import { RulesPopup } from '../mm/RulesForm'
import { addToPlaylist, createPlaylist, deletePlaylist, downloadTrack, playPlaylist, queueTracks, removeFromPlaylist, removeTrackDownload, setLike } from './ops'
import { radioStore } from '../state/radio'
import type { RadioSeed } from '../lib/mixing'
import { mixSet, playMix } from '../state/mixes'
import { nowPlayingStore } from '../state/nowPlaying'
import { isFollowing, releasesStore, useReleases } from '../state/releases'
import { useHistory } from '../state/history'
import { artistGenresOf, useGenres } from '../state/genres'
import { artistBio } from '../state/artistBio'
import { useLoad } from '../state/artistExtras'
import { openExternal } from '../pages/releases/parts'
import { PSheet } from '../mm/PSheet'
import { itemPic, itemSub, removeDownload } from '../mm/downloadParts'
import { Picture, type Pic } from '../mm/kit'
import { mixText } from '../mm/mixCards'
import { notForMe, toggleFollow } from '../mm/previewFeedback'
import { withMadeForYou } from '../state/madeForYou'
import { hideFromDayMix } from '../state/daymix'
import { isFollowed } from '../state/discovery'
import { previewId, previewsStore } from '../state/previews'
import { coverOfPlaylist } from '../pages/playlists/PlaylistCover'
import { useOutside } from '../mm/outside'

type Toast = ReturnType<typeof useToast>

interface Item {
  icon: IconName
  label: string
  /** quiet text on the right (sizes, formats) */
  end?: string
  danger?: boolean
  /** a quick tile that is on (Liked, Following) */
  on?: boolean
  /** opens the Add to playlist side menu */
  picker?: boolean
  run?: () => void
}
type Row = Item | '-'

interface Spec {
  head: { title: string; sub: string; art: ArtProps; round?: boolean; /** in place of `art` */ pic?: Pic }
  quick: Item[]
  items: Row[]
  /** the tracks this target stands for (Add to playlist) */
  trackIds: () => string[]
}

const startRadio = (toast: Toast, seed: RadioSeed) => {
  if (!radioStore.start(seed)) toast.show({ icon: 'sensors', mutedIcon: true, text: 'Nothing to play for this radio right now.' })
}

function trackQuality(c: Catalogue, id: string) {
  const t = c.tracks[id]
  return t ? qualityLabel('flac', { bitDepth: t.flac?.bitDepth, sampleRate: t.flac?.sampleRate }) : ''
}

/** What a menu shows for a target. */
function describe(
  t: ActionTarget,
  c: Catalogue,
  toast: Toast,
  lists: Map<string, Playlist>,
  dl: ReturnType<typeof useDownloads>,
  liked: ReadonlySet<string>,
  muted: (artistId: string) => boolean,
  phone: boolean,
): Spec | null {
  if (t.kind === 'track' || t.kind === 'player') {
    const tr = c.tracks[t.trackId]
    if (!tr) return null
    const album = c.albums[tr.albumId]
    const ids = () => [tr.id]
    const artists = songArtists(tr, c)
    const goArtist = () => (artists.length > 1 ? artistPicker.open(tr.id) : go(artistHref(album?.artistId ?? tr.artistId)))
    const details: Item = { icon: 'info', label: 'Song details', end: trackQuality(c, tr.id), run: () => actions.details({ kind: 'track', trackId: tr.id }) }
    const edit: Item = { icon: 'edit', label: 'Edit song info', run: () => actions.editInfo({ kind: 'track', trackId: tr.id }) }
    const head = { title: tr.title, sub: `${tr.artist} · ${album?.title ?? ''}`, art: { fileId: album?.cover } }
    const isLiked = liked.has(tr.id)
    const likeItem: Item = { icon: 'favorite', label: isLiked ? 'Liked' : 'Like', on: isLiked, run: () => setLike(toast, tr.id, !isLiked) }
    if (t.kind === 'player') {
      const radio: Item = { icon: 'graphic_eq', label: 'Start a radio from this song', run: () => startRadio(toast, { type: 'song', id: tr.id }) }
      const add: Item = { icon: 'playlist_add', label: 'Add to playlist', picker: true }
      const open = (to: string) => () => nowPlayingStore.closeAndGo(to)
      const editRow: Item = { icon: 'edit', label: 'Edit details', run: () => actions.editInfo({ kind: 'track', trackId: tr.id }) }
      return {
        head,
        trackIds: ids,
        quick: [],
        items: phone
          ? [add, radio, { icon: 'album', label: 'Go to album', run: open(albumHref(tr.albumId)) }, { icon: 'artist', label: 'Go to artist', run: () => (artists.length > 1 ? artistPicker.open(tr.id) : open(artistHref(album?.artistId ?? tr.artistId))()) }, editRow]
          : [radio, add, { icon: 'album', label: 'See the album', run: open(albumHref(tr.albumId)) }, editRow],
      }
    }
    const items: Row[] = [
      { icon: 'radio', label: 'Start radio', run: () => startRadio(toast, { type: 'song', id: tr.id }) },
      { icon: 'playlist_add', label: 'Add to playlist', picker: true },
    ]
    // phone only: keep this one song on the device
    if (dl.available) {
      const off = trackOffline(dl, tr)
      if (off.pinned) items.push({ icon: 'download_done', label: 'Remove download', end: off.bytes ? fmtBytes(off.bytes) : undefined, run: () => removeTrackDownload(toast, tr.id) })
      else if (!off.viaAlbum) items.push({ icon: 'download', label: 'Download', run: () => downloadTrack(toast, tr.id) })
    }
    items.push('-', { icon: 'album', label: 'Go to album', run: () => go(albumHref(tr.albumId)) }, { icon: 'person', label: 'Go to artist', run: goArtist }, '-', details, edit, '-')
    const pl = t.playlistId ? lists.get(t.playlistId) : undefined
    if (t.dayMix)
      items.push({
        icon: 'visibility_off',
        label: 'Hide for a month',
        run: () => {
          hideFromDayMix(tr.id)
          toast.show({ text: `${tr.title} won’t be in your Day mix for a month`, action: { label: 'Undo', onClick: () => hideFromDayMix(tr.id, false) } })
        },
      })
    if (pl && t.entryId && pl.id !== LIKED_ID && !pl.smart) items.push({ icon: 'remove_circle_outline', label: 'Remove from this playlist', run: () => removeFromPlaylist(toast, pl.id, [t.entryId!]) })
    else items.push({ icon: 'delete', label: 'Remove from library', danger: true, run: () => actions.confirmRemove({ kind: 'track', trackIds: [tr.id] }) })
    return {
      head,
      trackIds: ids,
      quick: [{ icon: 'playlist_play', label: 'Play next', run: () => queueTracks(toast, ids(), true) }, { icon: 'queue_music', label: 'Add to queue', run: () => queueTracks(toast, ids(), false) }, likeItem],
      items,
    }
  }
  if (t.kind === 'album') {
    const album = c.albums[t.albumId]
    if (!album) return null
    const ids = () => albumTrackIds(c, album.id)
    const ctx = { kind: 'album' as const, id: album.id, label: album.title }
    const info = albumInfos(c).get(album.id)
    const items: Row[] = [
      { icon: 'radio', label: 'Start radio', run: () => startRadio(toast, { type: 'album', id: album.id }) },
      { icon: 'playlist_add', label: 'Add to playlist', picker: true },
    ]
    if (dl.available) {
      const pinned = dl.prefs.pins.some((p) => p.kind === 'album' && p.id === album.id)
      items.push(pinned ? { icon: 'download_done', label: 'Remove download', run: () => downloadsStore.removeAlbum(album.id) } : { icon: 'download', label: 'Download', run: () => downloadsStore.pin('album', album.id) })
    }
    items.push(
      '-',
      { icon: 'person', label: 'Go to artist', run: () => go(artistHref(album.artistId)) },
      { icon: 'info', label: 'Album details', end: info?.bitDepth ? qualityLabel('flac', { bitDepth: info.bitDepth, sampleRate: info.sampleRate }) : undefined, run: () => actions.details({ kind: 'album', albumId: album.id }) },
      { icon: 'edit', label: 'Edit album info', run: () => actions.editInfo({ kind: 'album', albumId: album.id }) },
      '-',
      { icon: 'delete', label: 'Remove from library', danger: true, run: () => actions.confirmRemove({ kind: 'album', albumId: album.id }) },
    )
    return {
      head: { title: album.title, sub: ['Album', album.artist, album.year].filter(Boolean).join(' · '), art: { fileId: album.cover } },
      trackIds: ids,
      quick: [
        { icon: 'playlist_play', label: 'Play next', run: () => queueTracks(toast, ids(), true) },
        { icon: 'queue_music', label: 'Add to queue', run: () => queueTracks(toast, ids(), false) },
        { icon: 'shuffle', label: 'Shuffle', run: () => playList(ids(), ctx, { shuffle: true }) },
      ],
      items,
    }
  }
  if (t.kind === 'artist') {
    const info = artistInfos(c).get(t.artistId)
    if (!info) return null
    const ids = () => artistTrackIds(c, t.artistId)
    const ctx = { kind: 'artist' as const, id: t.artistId, label: info.artist.name }
    const following = !muted(t.artistId)
    return {
      head: { title: info.artist.name, sub: `Artist · ${info.tracks.toLocaleString('en-GB')} songs`, art: { fileId: info.albums[0]?.cover }, round: true },
      trackIds: ids,
      quick: [
        { icon: 'shuffle', label: 'Shuffle', run: () => playList(ids(), ctx, { shuffle: true }) },
        { icon: 'radio', label: 'Radio', run: () => startRadio(toast, { type: 'artist', id: t.artistId }) },
        {
          icon: following ? 'notifications_active' : 'notifications',
          label: following ? 'Following' : 'Follow',
          on: following,
          run: () => {
            releasesStore.setFollowing(t.artistId, !following)
            toast.show({ text: following ? `You won’t hear about new releases from ${info.artist.name}.` : `Following ${info.artist.name}. New releases show up in Releases.` })
          },
        },
      ],
      items: [
        { icon: 'confirmation_number', label: 'Concerts near you', run: () => go(href('concerts')) },
        { icon: 'new_releases', label: 'Releases', run: () => go(href('new')) },
        '-',
        // not on the artist's own page, where it would go nowhere
        ...(window.location.hash === artistHref(t.artistId) ? [] : [{ icon: 'person' as const, label: 'Go to artist', run: () => go(artistHref(t.artistId)) }]),
        { icon: 'info', label: 'About', run: () => actions.details({ kind: 'artist', artistId: t.artistId }) },
        '-',
        { icon: 'delete', label: 'Remove from library', danger: true, run: () => actions.confirmRemove({ kind: 'artist', artistId: t.artistId }) },
      ],
    }
  }
  if (t.kind === 'download') {
    const it = downloadItems(dl, c).find((x) => x.key === t.key)
    if (!it) return null
    const to = it.original ? 'opus' : 'flac'
    const open: Item | null =
      it.kind === 'playlist' ? { icon: 'queue_music', label: 'Open playlist', run: () => go(playlistHref(it.id)) } : it.kind === 'artist' ? { icon: 'person', label: 'Open artist', run: () => go(artistHref(it.id)) } : { icon: 'album', label: 'Open album', run: () => go(albumHref(it.kind === 'track' ? c.tracks[it.id].albumId : it.id)) }
    return {
      head: { title: it.title, sub: `${itemSub(it)}, ${fmtBytes(it.bytesDone)}`, art: {}, pic: itemPic(c, it) },
      trackIds: () => it.tracks,
      quick: [{ icon: 'play_arrow', on: true, label: 'Play', run: () => (it.kind === 'playlist' ? playPlaylist(it.id) : playList(it.tracks, it.kind === 'album' ? { kind: 'album', id: it.id, label: it.title } : { kind: 'library', id: `on-phone-${it.key}`, label: it.title })) }],
      items: [
        open,
        ...(it.canSwitch
          ? [
              {
                icon: 'high_quality' as const,
                label: to === 'flac' ? 'Switch to Original' : 'Switch to Opus 160',
                run: () => {
                  const before = dl.prefs
                  downloadsStore.setAlbumQuality(it.own, to)
                  toast.show({ text: `${it.title} changes to ${to === 'flac' ? 'Original' : 'Opus 160'}`, action: { label: 'Undo', onClick: () => downloadsStore.restore(before) } })
                },
              },
            ]
          : []),
        { icon: 'delete', label: 'Remove from this phone', run: () => removeDownload(toast, it) },
      ],
    }
  }
  if (t.kind === 'mix') {
    const m = withMadeForYou(mixSet())?.items.find((x) => x.id === t.mixId)
    if (!m) return null
    const ids = () => m.trackIds.filter((id) => c.tracks[id])
    const [title, sub] = mixText(m)
    return {
      head: { title, sub, art: { mix: { hue: m.hue, label: title } } },
      trackIds: ids,
      quick: [
        { icon: 'playlist_play', label: 'Play next', run: () => queueTracks(toast, ids(), true) },
        { icon: 'queue_music', label: 'Add to queue', run: () => queueTracks(toast, ids(), false) },
        ...(t.page ? [] : [{ icon: 'shuffle' as const, label: 'Shuffle', run: () => playMix(m, { shuffle: true }) }]),
      ],
      items: [
        ...(t.page ? [] : [{ icon: 'playlist_add' as const, label: 'Save as playlist', run: () => createPlaylist(toast, title, ids(), false) }, { icon: 'playlist_add' as const, label: 'Add to playlist', picker: true }]),
        { icon: 'file_export', label: 'Export as M3U', run: () => (downloadM3u(c, title, ids().map((id) => c.tracks[id])), toast.show({ text: `${title}.m3u8 exported` })) },
      ],
    }
  }
  if (t.kind === 'preview') {
    const x = previewsStore.get(previewId(t.dz))
    if (!x) return null
    const following = isFollowed(x.artistDz)
    return {
      head: { title: x.title, sub: x.artist, art: { src: x.cover } },
      trackIds: () => [],
      quick: [],
      items: [
        { icon: 'person_add', label: `${following ? 'Unfollow' : 'Follow'} ${x.artist}`, run: () => toggleFollow(toast, x) },
        { icon: 'thumb_down', label: 'Not for me', run: () => notForMe(toast, x) },
      ],
    }
  }
  if (t.kind === 'tracks') {
    return {
      head: { title: t.label, sub: `${t.trackIds.length.toLocaleString('en-GB')} songs`, art: { fileId: c.albums[c.tracks[t.trackIds[0]]?.albumId ?? '']?.cover } },
      trackIds: () => t.trackIds,
      quick: [
        { icon: 'playlist_play', label: 'Play next', run: () => queueTracks(toast, t.trackIds, true) },
        { icon: 'queue_music', label: 'Add to queue', run: () => queueTracks(toast, t.trackIds, false) },
        { icon: 'playlist_add', label: 'Add to playlist', picker: true },
      ],
      items: [{ icon: 'playlist_add', label: 'Save as playlist', run: () => createPlaylist(toast, t.label, t.trackIds, false) }],
    }
  }
  const p = lists.get(t.playlistId)
  if (!p) return null
  const info = playlistInfo(c, p)
  const ids = () => info.ids
  const quick: Item[] = [
    { icon: 'playlist_play', label: 'Play next', run: () => queueTracks(toast, ids(), true) },
    { icon: 'queue_music', label: 'Add to queue', run: () => queueTracks(toast, ids(), false) },
    { icon: 'shuffle', label: 'Shuffle', run: () => playPlaylist(p.id, { shuffle: true }) },
  ]
  const off = dl.available ? playlistOffline(dl, c, p) : null
  const download: Item | null = off ? (off.wanted ? { icon: 'download_done', label: 'Remove download', end: off.bytesDone ? fmtBytes(off.bytesDone) : undefined, run: () => downloadsStore.removePlaylist(p.id) } : { icon: 'download', label: 'Download', run: () => downloadsStore.pin('playlist', p.id) }) : null
  const exportM3u: Item = { icon: 'file_export', label: 'Export as M3U', run: () => downloadM3u(c, p.name, info.rows.map((r) => r.track)) }
  const kind = p.id === LIKED_ID ? 'Auto playlist' : p.smart ? 'Smart playlist' : 'Playlist'
  const head = { title: p.name, sub: `${kind} · ${info.ids.length.toLocaleString('en-GB')} songs`, art: coverOfPlaylist(c, p) }
  let items: (Row | null)[]
  if (p.id === LIKED_ID) items = [download, { icon: 'content_copy', label: 'Copy to a new playlist', run: () => createPlaylist(toast, `${p.name} copy`, ids(), false) }, exportM3u]
  else if (p.smart)
    items = [
      { icon: 'tune', label: 'Edit rules', run: () => actions.smartPlaylist(p.id) },
      { icon: 'edit', label: 'Edit details', run: () => actions.editPlaylist(p.id) },
      download,
      { icon: 'playlist_add_check', label: 'Save as a normal playlist', run: () => createPlaylist(toast, p.name, ids(), false) },
      '-',
      { icon: 'delete', label: 'Delete smart playlist', danger: true, run: () => deletePlaylist(toast, p.id) },
    ]
  else
    items = [
      { icon: 'edit', label: 'Edit details', run: () => actions.editPlaylist(p.id) },
      download,
      { icon: 'content_copy', label: 'Duplicate', run: () => createPlaylist(toast, `${p.name} copy`, ids(), false) },
      exportM3u,
      '-',
      { icon: 'delete', label: 'Delete playlist', danger: true, run: () => deletePlaylist(toast, p.id) },
    ]
  return { head, quick, trackIds: ids, items: items.filter((x): x is Row => x !== null) }
}

function useSpec(target: ActionTarget): Spec | null {
  const { data } = useLibrary()
  const toast = useToast()
  const { byId } = usePlaylists()
  const dl = useDownloads()
  const liked = useLikedIndex()
  const rs = useReleases()
  const phone = useIsPhone()
  return useMemo(() => {
    const muted = (id: string) => !isFollowing(rs.doc, id)
    return data ? describe(target, data, toast, byId, dl, liked.ids, muted, phone) : null
  }, [data, target, toast, byId, dl, liked, rs.doc, phone])
}

/* ── Host ───────────────────────────────────────────── */

export function ActionHost() {
  const { menu, dialog } = useActions()
  const phone = useIsPhone()

  // Esc closes the menu before anything under it sees the key; Android Back too (popups do their own)
  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      actions.closeTop()
    }
    window.addEventListener('keydown', onKey, true)
    const off = registerBack(() => actions.closeTop(), 'top')
    return () => {
      window.removeEventListener('keydown', onKey, true)
      off()
    }
  }, [menu])

  // a route change or a width change takes the menu away
  useEffect(() => {
    const close = () => actions.closeMenu()
    let w = window.innerWidth
    const onResize = () => {
      if (window.innerWidth === w) return
      w = window.innerWidth
      close()
    }
    window.addEventListener('hashchange', close)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('hashchange', close)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <>
      {phone ? <MenuSheetHost menu={menu} /> : menu && <MenuPop key={menu.key} target={menu.target} at={menu.at} picker={menu.picker} by={menu.by} />}
      {dialog?.kind === 'new' && <NewPlaylist trackIds={dialog.trackIds} hint={dialog.hint} open={!!dialog.open} name={dialog.name} />}
      {dialog?.kind === 'edit' && <EditPlaylist playlistId={dialog.playlistId} />}
      {dialog?.kind === 'remove' && <RemovePopup target={dialog.target} />}
      {dialog?.kind === 'smart' && <RulesPopup key={dialog.playlistId ?? 'new'} playlistId={dialog.playlistId} />}
      {dialog?.kind === 'details' && <DetailsDialog target={dialog.target} />}
      {dialog?.kind === 'editInfo' && dialog.target.kind === 'track' && <EditSong key={dialog.target.trackId} trackId={dialog.target.trackId} />}
      {dialog?.kind === 'editInfo' && dialog.target.kind === 'album' && <EditAlbum key={dialog.target.albumId} albumId={dialog.target.albumId} />}
    </>
  )
}

/* ── The menu body (shared by the popover and the sheet) ── */

function MenuBody({ spec, target, phone, sub, setSub, flip }: { spec: Spec; target: ActionTarget; phone?: boolean; sub: boolean; setSub: (v: boolean) => void; flip?: boolean }) {
  const pick = (it: Item) => {
    if (it.picker) return setSub(!sub || !!phone)
    actions.closeMenu()
    it.run?.()
  }
  const rows = [...spec.quick, ...spec.items.filter((x): x is Item => x !== '-')]
  const row = (it: Item) => (
    <button
      key={it.label}
      type="button"
      role="menuitem"
      className={`nv ${it.picker && sub && !phone ? 'is-hover' : ''}`}
      style={{ ...ROW, ...(it.danger ? { color: 'var(--err)' } : null) }}
      onMouseEnter={phone ? undefined : () => setSub(!!it.picker)}
      onClick={() => pick(it)}
    >
      <Icon name={it.icon} filled={it.on} style={{ fontSize: 24 }} />
      <span style={{ flex: 1 }}>{it.label}</span>
      {it.end && <span style={{ color: 'var(--q)', fontSize: 15 }}>{it.end}</span>}
      {it.picker && <Icon name="chevron_right" style={{ fontSize: 22, color: 'var(--q)' }} />}
    </button>
  )
  if (phone)
    return sub ? (
      <>
        <button type="button" className="nv" style={ROW} onClick={() => setSub(false)}>
          <Icon name="arrow_back" style={{ fontSize: 24 }} />
          Add to playlist
        </button>
        <div className="mm-menu-list">
          <PlaylistPicker spec={spec} target={target} />
        </div>
      </>
    ) : (
      <>
        <div className="pwho">
          {spec.head.pic ? (
            <span style={{ width: 48, height: 48, flex: 'none' }}>
              <Picture pic={spec.head.pic} r={spec.head.pic.round ? '50%' : '12px'} />
            </span>
          ) : (
            <Art {...spec.head.art} round={spec.head.round} size={48} />
          )}
          <span style={{ minWidth: 0 }}>
            <span className="el">{spec.head.title}</span>
            <span className="el ss">{spec.head.sub}</span>
          </span>
        </div>
        <div className="mm-menu-list">{rows.map(row)}</div>
      </>
    )
  return (
    <div className={`pill pop mm-menu ${flip ? 'is-flip' : ''}`} role="menu" aria-label={spec.head.title}>
      {rows.map(row)}
      {sub && (
        <div className="pill pop mm-menu mm-menu-sub" role="menu" aria-label="Add to playlist" onMouseEnter={() => setSub(true)}>
          <PlaylistPicker spec={spec} target={target} />
        </div>
      )}
    </div>
  )
}

const ROW: CSSProperties = { width: '100%', height: 48, padding: '0 20px 0 14px', borderRadius: 24, fontSize: 16, textAlign: 'left', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 14, flex: 'none' }

/** Add to playlist: New playlist, then your playlists (a check on the ones the song is already in). */
function PlaylistPicker({ spec, target }: { spec: Spec; target: ActionTarget }) {
  const { list } = usePlaylists()
  const { data } = useLibrary()
  const toast = useToast()
  const own = target.kind === 'playlist' ? target.playlistId : null
  const shown = list.filter((p) => p.id !== own && p.id !== LIKED_ID && !p.smart)
  const has = useMemo(() => (data && (target.kind === 'track' || target.kind === 'player') ? playlistsWith(data, list, target.trackId) : new Set<string>()), [data, list, target])
  return (
    <>
      <button type="button" className="nv" role="menuitem" style={ROW} onClick={() => actions.newPlaylist(spec.trackIds(), spec.head.title)}>
        <Icon name="add" style={{ fontSize: 24 }} />
        New playlist
      </button>
      {shown.map((p) => (
        <button
          key={p.id}
          type="button"
          className="nv"
          role="menuitem"
          style={ROW}
          onClick={() => {
            actions.closeMenu()
            addToPlaylist(toast, p.id, spec.trackIds())
          }}
        >
          <Icon name="queue_music" style={{ fontSize: 24 }} />
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
          {has.has(p.id) && <Icon name="check" style={{ fontSize: 22, color: 'var(--blue)' }} />}
        </button>
      ))}
    </>
  )
}

/* ── Desktop: a glass menu at the button or the pointer ── */

const W = 300

function MenuPop({ target, at, picker, by }: { target: ActionTarget; at: { x: number; y: number }; picker: boolean; by: Element | null }) {
  const spec = useSpec(target)
  const ref = useRef<HTMLDivElement>(null)
  const [sub, setSub] = useState(picker)
  const [pos, setPos] = useState<{ left: number; top: number; flip: boolean } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const h = el.offsetHeight
    const vw = winW()
    const vh = winH()
    const [x, y] = [px(at.x), px(at.y)]
    // the player's own menu stands over its button
    const more = target.kind === 'player' ? document.querySelector('.dock [aria-label="Song menu"]') : null
    const btn = more && box(more)
    if (btn) return setPos({ left: btn.right + 18 - el.offsetWidth, top: btn.top - 34 - h, flip: true })
    const left = Math.max(8, Math.min(x - (x > vw - W - 8 ? W : 0), vw - W - 8))
    const top = y + h > vh - 8 ? Math.max(8, vh - 8 - h) : y
    setPos({ left, top, flip: left + W + 248 > vw })
  }, [at, spec, target])

  useOutside(true, (el) => !!el.closest('.sn-ctx-pop') || !!by?.contains(el), () => actions.closeMenu(), true)
  useEffect(() => {
    const away = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return
      actions.closeMenu()
    }
    const t = window.setTimeout(() => {
      document.addEventListener('scroll', away, true)
    }, 0)
    return () => {
      window.clearTimeout(t)
      document.removeEventListener('scroll', away, true)
    }
  }, [])

  // place the side menu level with Add to playlist
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !sub) return
    const row = el.querySelector<HTMLElement>('.nv.is-hover')
    const side = el.querySelector<HTMLElement>('.mm-menu-sub')
    if (side) {
      const top = row ? row.offsetTop - 8 : 8
      const over = box(el).top + top + side.offsetHeight - (winH() - 8)
      side.style.top = `${Math.max(-box(el).top + 8, top - Math.max(0, over))}px`
    }
  }, [sub, pos])

  if (!spec) return null
  const style: CSSProperties = pos ? { position: 'fixed', zIndex: 1000, left: pos.left, top: pos.top } : { position: 'fixed', zIndex: 1000, left: at.x, top: at.y, visibility: 'hidden' }
  return createPortal(
    <div ref={ref} className="sn-ctx-pop" style={style} onContextMenu={(e) => e.preventDefault()}>
      <MenuBody spec={spec} target={target} sub={sub} setSub={setSub} flip={pos?.flip} />
    </div>,
    document.body,
  )
}

/* ── Phone: the same menu as a bottom sheet ── */

function MenuSheetHost({ menu }: { menu: { key: number; target: ActionTarget; picker: boolean } | null }) {
  if (!menu) return null
  return (
    <PSheet label="Actions" role="menu" onClose={() => actions.closeMenu()}>
      <MenuSheet key={menu.key} target={menu.target} picker={menu.picker} />
    </PSheet>
  )
}

function MenuSheet({ target, picker }: { target: ActionTarget; picker: boolean }) {
  const spec = useSpec(target)
  const [sub, setSub] = useState(picker)
  if (!spec) return null
  return <MenuBody spec={spec} target={target} phone sub={sub} setSub={setSub} />
}

/* ── Song / album / artist details (editing: actions/EditInfo.tsx) ── */

/** The artist's description from Wikipedia: the first paragraph, the rest behind Read more. */
function ArtistBio({ artist }: { artist: Artist }) {
  const mbid = useReleases().doc.resolved[artist.id]?.mbid
  const [all, setAll] = useState(false)
  const res = useLoad(`bio:${artist.id}:${mbid ?? ''}`, () => artistBio(artist, mbid))
  if (res.state === 'loading')
    return (
      <div className="sn-bio" aria-busy="true" aria-label="Loading the description">
        {['100%', '96%', '98%', '60%'].map((w, i) => (
          <Skeleton key={i} width={w} height={14} radius={4} />
        ))}
      </div>
    )
  if (res.state === 'none') return <p className="sn-bio-none">{navigator.onLine ? 'The description couldn’t be loaded. Try again in a moment.' : 'You’re offline. The description loads when you’re back online.'}</p>
  const bio = res.value.bio
  if (!bio) return <p className="sn-bio-none">No description found for this artist.</p>
  return (
    <div className="sn-bio">
      {(all ? bio.text : bio.text.slice(0, 1)).map((p, i) => (
        <p key={i} lang={bio.lang}>
          {p}
        </p>
      ))}
      <div className="sn-bio-foot">
        {bio.text.length > 1 && (
          <Button variant="outlined" size="sm" onClick={() => setAll((v) => !v)}>
            {all ? 'Show less' : 'Read more'}
          </Button>
        )}
        <a
          href={bio.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault()
            openExternal(bio.url)
          }}
        >
          {bio.source === 'Wikipedia' ? 'From Wikipedia, CC BY-SA' : 'From Wikidata'}
        </a>
      </div>
    </div>
  )
}

function DetailsDialog({ target }: { target: DetailsTarget }) {
  const { data } = useLibrary()
  const { doc: genreDoc } = useGenres()
  const plays = useHistory().plays
  const close = () => actions.closeDialog()
  if (!data) return null
  if (target.kind === 'track') {
    const t = data.tracks[target.trackId]
    if (!t) return null
    const album = data.albums[t.albumId]
    const n = plays.filter((p) => p.trackId === t.id).length
    const items: [string, React.ReactNode][] = [
      ['Artist', t.artist],
      ['Album', album?.title ?? ''],
      ['Length', t.duration ? fmtTotal(t.duration) : '—'],
      ['Format', trackQuality(data, t.id)],
      ['Size', t.flac?.size ? fmtBytes(t.flac.size) : '—'],
      ['Added', fmtAdded(t.addedAt) || '—'],
      ['Your plays', n.toLocaleString('en-GB')],
    ]
    return (
      <InfoPopup onClose={close} title={t.title} sub={[t.artist, album?.title].filter(Boolean).join(', ')}>
        <Facts layout="rows" items={items} />
      </InfoPopup>
    )
  }
  if (target.kind === 'artist') {
    const info = artistInfos(data).get(target.artistId)
    if (!info) return null
    const ids = new Set(artistTrackIds(data, target.artistId))
    const counts = new Map<string, number>()
    let total = 0
    for (const p of plays) {
      if (!ids.has(p.trackId)) continue
      total++
      counts.set(p.trackId, (counts.get(p.trackId) ?? 0) + 1)
    }
    const top = [...counts].sort((x, y) => y[1] - x[1])[0]
    const bytes = info.albums.reduce((sum, al) => sum + (albumInfos(data).get(al.id)?.bytes ?? 0), 0)
    return (
      <InfoPopup onClose={close} title={info.artist.name} sub="About the artist">
        <ArtistBio key={info.artist.id} artist={info.artist} />
        <Facts
          layout="rows"
          items={[
            ['Genres', artistGenresOf(genreDoc, data, target.artistId).genres.slice(0, 4).join(', ') || '—'],
            ['Albums', info.albums.length.toLocaleString('en-GB')],
            ['Songs', info.tracks.toLocaleString('en-GB')],
            ['Length', info.seconds ? fmtTotal(info.seconds) : '—'],
            ['Size', bytes ? fmtBytes(bytes) : '—'],
            ['Added', fmtAdded(info.artist.addedAt) || '—'],
            ['Your plays', total.toLocaleString('en-GB')],
            ['Most played', top ? (data.tracks[top[0]]?.title ?? '—') : '—'],
          ]}
        />
      </InfoPopup>
    )
  }
  const a = data.albums[target.albumId]
  if (!a) return null
  const info = albumInfos(data).get(a.id)
  return (
    <InfoPopup onClose={close}
      title={a.title}
      sub={[a.artist, a.year].filter(Boolean).join(', ')}
    >
      <Facts
        layout="rows"
        items={[
          ['Artist', a.artist],
          ['Released', a.year ? String(a.year) : '—'],
          ['Songs', String(info?.tracks.length ?? '—')],
          ['Length', info ? fmtTotal(info.seconds) : '—'],
          ['Quality', info?.bitDepth ? qualityLabel('flac', { bitDepth: info.bitDepth, sampleRate: info.sampleRate }) : '—'],
          ['Size', info ? fmtBytes(info.bytes) : '—'],
          ['Added', fmtAdded(a.addedAt) || '—'],
        ]}
      />
    </InfoPopup>
  )
}
