/**
 * Album (DS Album board). Two columns over the cover's ambience. Left (sticky): the cover; title; artist with
 * avatar; Album • year • genre with the quality badge; songs and length; "Heard … · … left" while it plays;
 * a few quiet detail lines (released, added and size, your plays and most played); then Download (phone),
 * Like, Play, Shuffle, More. Right: the tracklist (number, title, your plays, a heart on liked songs, time),
 * then a More by shelf. The phone stacks the same pieces.
 */
import { Fragment, useMemo } from 'react'
import { Art, Empty, IconButton, MediaCard, SideHeader, QualityBadge, Shelf, artistArt, formatTime, qualityKind, qualityLabel, useToast } from '../../components/ui'
import { LikeButton } from '../../components/LikeButton'
import { ListSection, SongRow } from '../../components/list/SongList'
import { fmtLeft, playsLabel, usePlayCounts, useTimeLeft, type ListSong } from '../../components/list/listUtils'
import { actions, trackDrag } from '../../actions/actions'
import { useCover } from '../../lib/covers'
import { playerStore } from '../../state/player'
import { albumGenresOf, useGenres } from '../../state/genres'
import { useLibrary, type Track } from '../../state/library'
import { albumHref, artistHref } from '../../shell/routes'
import { RELEASE_LABEL, albumInfos, artistInfos, fmtAdded, fmtBytes, fmtLength } from '../../state/views'
import { trackDownload } from './DownloadButton'
import { albumOffline, downloadsStore, useDownloadProgress, useDownloads } from '../../state/downloads'
import { playList, useContextState } from './playback'
import { useIsPhone } from '../../state/viewport'
import { useLikedIndex } from '../../state/likes'
import { LIKED_NAME, playlistsStore } from '../../state/playlists'
import { useAmbience } from '../../state/ambience'

function released(date?: string, year?: number): string | null {
  if (date && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    const d = new Date(`${date.slice(0, 10)}T12:00:00`)
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  }
  return year ? String(year) : null
}

/** "Heard 10:06 · 27 min left" while this album plays. */
function HeardLine({ songs, current }: { songs: ListSong[]; current: number }) {
  const total = songs.reduce((a, x) => a + x.len, 0)
  const left = useTimeLeft(songs, current)
  return (
    <>
      Heard {formatTime(Math.max(0, total - left))} · {fmtLeft(left)}
    </>
  )
}

export function AlbumPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const info = data ? albumInfos(data).get(id) : undefined
  const album = info?.album
  const cover = useCover(album?.cover)
  useAmbience(cover)
  const ctx = useContextState('album', id)
  const dl = useDownloads()
  const dlNow = useDownloadProgress()
  const { doc: genreDoc } = useGenres()
  const phone = useIsPhone()
  const counts = usePlayCounts()
  const liked = useLikedIndex()
  const toast = useToast()
  const songs: ListSong[] = useMemo(() => info?.tracks.map((t) => ({ id: t.id, len: t.duration || 0 })) ?? [], [info])

  if (!data) return null
  if (!info || !album) return <Empty icon="album" title="This album isn’t in your library" body="It may have been renamed or removed in the last import." />

  const ids = info.tracks.map((t) => t.id)
  const discs: { disc: number; tracks: Track[] }[] = []
  for (const t of info.tracks) {
    const d = t.disc || 1
    if (discs.at(-1)?.disc !== d) discs.push({ disc: d, tracks: [] })
    discs.at(-1)!.tracks.push(t)
  }
  const context = { kind: 'album' as const, id: album.id, label: album.title }
  const others = (artistInfos(data).get(album.artistId)?.albums ?? []).filter((a) => a.id !== album.id)
  const kind = RELEASE_LABEL[info.kind].one
  const various = info.tracks.some((t) => t.artist !== album.artist)
  const genres = albumGenresOf(genreDoc, album).genres
  const current = ctx.active && ctx.currentId ? ids.indexOf(ctx.currentId) : -1
  const totalPlays = info.tracks.reduce((s, t) => s + (counts.get(t.id) ?? 0), 0)
  const most = info.tracks.reduce<Track | null>((m, t) => ((counts.get(t.id) ?? 0) > (m ? (counts.get(m.id) ?? 0) : 0) ? t : m), null)
  const allLiked = ids.length > 0 && ids.every((x) => liked.ids.has(x))
  const off = dl.available ? albumOffline(dl, album.id) : null
  const downloaded = !!dl.prefs.pins.some((p) => p.kind === 'album' && p.id === album.id)

  const onPlay = () => (ctx.active ? playerStore.toggle() : playList(ids, context))
  const playAt = (i: number) => (ctx.active && ctx.currentId === ids[i] ? playerStore.toggle() : playList(ids, context, { start: i }))
  const likeAlbum = () => {
    const on = !allLiked
    let n = 0
    for (const x of ids) {
      if (on && !liked.ids.has(x)) n += playlistsStore.setLiked(x, true).length ? 1 : 0
      if (!on && liked.ids.has(x)) n += playlistsStore.setLiked(x, false, liked.entries.get(x) ?? []).length ? 1 : 0
    }
    if (n) toast.show({ icon: 'favorite', text: `${on ? 'Added' : 'Removed'} ${n} ${n === 1 ? 'song' : 'songs'} ${on ? 'to' : 'from'} ${LIKED_NAME}` })
  }

  const facts: [string, React.ReactNode][] = [
    ['Released', released(album.date, album.year) ?? '—'],
    ['Added', `${fmtAdded(album.addedAt)} · ${fmtBytes(info.bytes)}`],
    ['', totalPlays ? `${playsLabel(totalPlays)}${most ? ` · most played: ${most.title}` : ''}` : 'Not played yet'],
  ]
  if (off && (off.done || off.complete)) facts.push(['On this phone', off.complete ? `All ${info.tracks.length} songs` : `${off.done} of ${off.count} songs`])

  const header = (
    <SideHeader
      art={<Art fileId={album.cover} variant="header" placeholder="album" />}
      title={album.title}
      who={
        album.artists && album.artists.length > 1 ? (
          // several album artists (set in Edit album info): each name is its own link
          <span className="sn-header-artist is-many">
            <span className="sn-header-artists-av">
              {album.artists.slice(0, 2).map((x) => (
                <Art key={x.id} {...artistArt(data.artists[x.id])} />
              ))}
            </span>
            <span>
              {album.artists.map((x, i) => (
                <Fragment key={x.id}>
                  {i > 0 && ', '}
                  <a href={artistHref(x.id)}>{data.artists[x.id]?.name ?? x.name}</a>
                </Fragment>
              ))}
            </span>
          </span>
        ) : (
          <a className="sn-header-artist" href={artistHref(album.artistId)}>
            <Art {...artistArt(data.artists[album.artistId])} />
            <span>{album.artist}</span>
          </a>
        )
      }
      meta={
        <>
          {[kind, album.year, genres[0]].filter(Boolean).join(' • ')}
          {info.tracks.length > 0 && <QualityBadge kind={qualityKind('flac', info.bitDepth, info.sampleRate)}>{qualityLabel('flac', { bitDepth: info.bitDepth, sampleRate: info.sampleRate })}</QualityBadge>}
        </>
      }
      stats={`${info.tracks.length} ${info.tracks.length === 1 ? 'song' : 'songs'} • ${fmtLength(info.seconds)}`}
      progress={current >= 0 ? <HeardLine songs={songs} current={current} /> : undefined}
      facts={facts}
      actions={
        <>
          {dl.available && (
            <IconButton
              icon={downloaded ? 'download_done' : 'download'}
              label={downloaded ? 'Remove download' : 'Download'}
              variant="filled"
              pressed={downloaded}
              onClick={() => (downloaded ? downloadsStore.removeAlbum(album.id) : downloadsStore.pin('album', album.id))}
            />
          )}
          <IconButton icon="favorite" label={allLiked ? 'Unlike album' : 'Like album'} variant="filled" pressed={allLiked} onClick={likeAlbum} />
          <IconButton icon={ctx.playing ? 'pause' : 'play_arrow'} label={ctx.playing ? 'Pause' : 'Play'} variant="play-lg" disabled={!ids.length} onClick={onPlay} />
          <IconButton icon="shuffle" label="Shuffle" variant="filled" disabled={!ids.length} onClick={() => playList(ids, context, { shuffle: true })} />
          <IconButton icon="more_vert" label="More" variant="filled" more onClick={(e) => actions.menu({ kind: 'album', albumId: album.id }, e.currentTarget)} />
        </>
      }
    />
  )

  const tracklist =
    info.tracks.length === 0 ? (
      <Empty icon="album" title="No songs found" body={`Drive has no files for ${album.title} right now. Upload the songs again.`} />
    ) : (
      <div className="sn-tracklist" role="list">
        {discs.map((d) => (
          <div key={d.disc} role="presentation">
            {discs.length > 1 && <ListSection phone={phone} label={`Disc ${d.disc}`} right={`${d.tracks.length} songs`} />}
            {d.tracks.map((t) => {
              const i = ids.indexOf(t.id)
              const plays = counts.get(t.id) ?? 0
              const isLiked = liked.ids.has(t.id)
              return (
                <SongRow
                  key={t.id}
                  phone={phone}
                  n={String(t.track ?? i + 1)}
                  title={t.title}
                  sub={[various || t.artist !== album.artist ? t.artist : null, plays ? playsLabel(plays) : null].filter(Boolean).join(' • ') || undefined}
                  liked={isLiked}
                  like={<LikeButton trackId={t.id} size="sm" />}
                  download={dl.available && !phone ? (trackDownload(dl, t, dlNow) ?? null) : undefined}
                  time={t.duration ? formatTime(t.duration) : '—'}
                  meta={phone && t.duration ? formatTime(t.duration) : undefined}
                  current={i === current}
                  playing={ctx.playing}
                  onPlay={() => playAt(i)}
                  onMore={(e) => actions.menu({ kind: 'track', trackId: t.id }, e)}
                  phoneTarget={{ kind: 'track', trackId: t.id }}
                  rowProps={phone ? undefined : trackDrag(() => [t.id], `${t.title} · ${t.artist}`)}
                />
              )
            })}
          </div>
        ))}
      </div>
    )

  const moreBy = others.length > 0 && (
    <Shelf
      title={`More by ${album.artist}`}
      action={
        <a className="sn-btn sn-btn--outlined" href={artistHref(album.artistId)}>
          View artist
        </a>
      }
    >
      {others.map((a) => {
        const ai = albumInfos(data).get(a.id)
        return (
          <MediaCard
            key={a.id}
            title={a.title}
            subtitle={[ai ? RELEASE_LABEL[ai.kind].one : 'Album', a.year].filter(Boolean).join(' · ')}
            art={{ fileId: a.cover, placeholder: 'album' }}
            href={albumHref(a.id)}
            onPlay={() => playList((ai?.tracks ?? []).map((t) => t.id), { kind: 'album', id: a.id, label: a.title })}
            onMore={(e) => actions.menu({ kind: 'album', albumId: a.id }, e)}
          />
        )
      })}
    </Shelf>
  )

  if (phone)
    return (
      <>
        {header}
        {tracklist}
        {moreBy}
      </>
    )
  return (
    <>
      <div className="sn-album">
        <div className="sn-album-side">{header}</div>
        <div className="sn-album-main">{tracklist}</div>
      </div>
      {moreBy}
    </>
  )
}
