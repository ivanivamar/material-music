/** An album: its cover and actions, the songs, the facts beside them, and more by the artist. */
import { Fragment } from 'react'
import { actions, trackDrag } from '../actions/actions'
import { usePlayCounts, useTimeLeft, type ListSong } from '../components/list/listUtils'
import { formatTime, useToast } from '../components/ui'
import { albumTrackIds, playList, useContextState } from '../pages/library/playback'
import { albumHref, artistHref, go, libraryHref } from '../shell/routes'
import { albumOffline, downloadsStore, useDownloads } from '../state/downloads'
import { albumGenresOf, useGenres } from '../state/genres'
import { useLibrary, type Album as AlbumDoc, type Catalogue, type Track } from '../state/library'
import { useLikedIndex } from '../state/likes'
import { playerStore, usePlayer } from '../state/player'
import { playlistsStore } from '../state/playlists'
import { useIsPhone } from '../state/viewport'
import { RELEASE_LABEL, albumInfos, artistInfos, fmtBytes } from '../state/views'
import { Card, Chip, Picture, cx, sx } from './kit'
import { usePageHead } from './pageHead'
import { BigCover, Blank, HeadIb, MoreButton, PlayRound, ShuffleChip, useCoverGlow } from './pageParts'
import { artPic, coverPic } from './pics'
import { RowHead, SongRow, agoText, lengthText, qualityWord, songsN } from './rows'

function released(a: AlbumDoc): string {
  if (a.date && /^\d{4}-\d{2}-\d{2}/.test(a.date)) return new Date(`${a.date.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return a.year ? String(a.year) : 'Unknown'
}

/** "Heard 10:06, 27 min left", while the album plays. */
function Heard({ songs, at }: { songs: ListSong[]; at: number }) {
  const left = useTimeLeft(songs, at)
  const total = songs.reduce((n, s) => n + s.len, 0)
  return (
    <>
      Heard {formatTime(Math.max(0, total - left))}, {Math.max(1, Math.round(left / 60))} min left
    </>
  )
}

/** Cards of albums, with their own play and menu. */
export function AlbumCards({ c, albums, sub }: { c: Catalogue; albums: AlbumDoc[]; sub?: (a: AlbumDoc) => string }) {
  const p = usePlayer()
  const infos = albumInfos(c)
  return albums.map((a) => {
    const current = p.index >= 0 && p.context?.kind === 'album' && p.context.id === a.id
    const ids = () => albumTrackIds(c, a.id)
    return (
      <Card
        key={a.id}
        title={a.title}
        sub={sub ? sub(a) : [RELEASE_LABEL[infos.get(a.id)?.kind ?? 'album'].one, a.year].filter(Boolean).join(', ')}
        pic={coverPic(a.cover)}
        current={current}
        playing={current && p.playing}
        onOpen={() => go(albumHref(a.id))}
        onPlay={() => (current ? playerStore.toggle() : playList(ids(), { kind: 'album', id: a.id, label: a.title }))}
        onMenu={(e) => actions.menu({ kind: 'album', albumId: a.id }, e)}
        drag={trackDrag(ids, a.title) as React.HTMLAttributes<HTMLElement>}
      />
    )
  })
}

export function AlbumPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const phone = useIsPhone()
  const info = data ? albumInfos(data).get(id) : undefined
  const a = info?.album
  const ctx = useContextState('album', id)
  const { doc: genreDoc } = useGenres()
  const counts = usePlayCounts()
  const liked = useLikedIndex()
  const dl = useDownloads()
  const toast = useToast()
  const pic = coverPic(a?.cover)
  const [ref, col] = useCoverGlow(pic)
  const ids = info?.tracks.map((t) => t.id) ?? []
  const context = { kind: 'album' as const, id, label: a?.title ?? '' }
  const play = () => (ctx.active ? playerStore.toggle() : playList(ids, context))
  usePageHead(a ? { title: a.title, col, playing: ctx.playing, onPlay: play } : null)

  if (!data) return null
  if (!info || !a)
    return (
      <Blank title="This album isn’t in your library" text="It may have been renamed or removed.">
        <Chip lead className={phone ? undefined : 'big'} onClick={() => go(libraryHref('albums'))}>
          Go to Library
        </Chip>
      </Blank>
    )

  const songs: ListSong[] = info.tracks.map((t) => ({ id: t.id, len: t.duration || 0 }))
  const at = ctx.active && ctx.currentId ? ids.indexOf(ctx.currentId) : -1
  const facts = [RELEASE_LABEL[info.kind].one, a.year, albumGenresOf(genreDoc, a).genres[0], songsN(info.tracks.length), info.tracks.length === 1 ? formatTime(info.seconds) : lengthText(info.seconds)].filter(Boolean).join(', ')
  const quality = qualityWord(info.bitDepth, info.sampleRate)
  const allLiked = ids.length > 0 && ids.every((x) => liked.ids.has(x))
  const likeAll = () => {
    const was = new Set(liked.ids)
    const set = (on: boolean, only?: (x: string) => boolean) => ids.forEach((x) => (!only || only(x)) && was.has(x) !== on && playlistsStore.setLiked(x, on, liked.entries.get(x) ?? []))
    set(!allLiked)
    toast.show({
      text: allLiked ? 'Album no longer liked' : 'Every song liked',
      action: { label: 'Undo', onClick: () => ids.forEach((x) => was.has(x) !== !allLiked && playlistsStore.setLiked(x, was.has(x))) },
    })
  }
  const total = info.tracks.reduce((n, t) => n + (counts.get(t.id) ?? 0), 0)
  const most = info.tracks.reduce<Track | null>((m, t) => ((counts.get(t.id) ?? 0) > (m ? (counts.get(m.id) ?? 0) : 0) ? t : m), null)
  const off = dl.available ? albumOffline(dl, id) : null
  const pinned = dl.prefs.pins.some((p) => p.kind === 'album' && p.id === id)
  const kHz = (info.sampleRate ?? 44100) / 1000
  const list: [string, string][] = [
    ['Released', released(a)],
    ['Added', agoText(a.addedAt)],
    ['Size', fmtBytes(info.bytes)],
    ['Quality', `FLAC ${info.bitDepth ?? 16}/${Number.isInteger(kHz) ? kHz : kHz.toFixed(1)}`],
    ['Your plays', total.toLocaleString('en-US')],
    ...(most ? ([['Most played', most.title]] as [string, string][]) : []),
    ...(off && (off.done || off.complete) ? ([['On this phone', off.complete ? 'Every song' : `${off.done} of ${off.count} songs`]] as [string, string][]) : []),
  ]
  const artists = a.artists && a.artists.length > 1 ? a.artists : [{ id: a.artistId, name: a.artist }]
  const discs = [...new Set(info.tracks.map((t) => t.disc || 1))]
  const others = (artistInfos(data).get(a.artistId)?.albums ?? []).filter((x) => x.id !== id)

  const who = (
    <div className="mm-who">
      {artists.map((x) => (
        <button key={x.id} type="button" className={cx('alink', phone && 'pal')} onClick={() => go(artistHref(x.id))} style={phone ? undefined : sx('margin: 14px 0 0; height: 48px; font-size: 20px; display: flex; align-items: center; gap: 14px')}>
          <span className="ph">
            <Picture pic={artPic(data, data.artists[x.id])} r="50%" style={{ width: phone ? 32 : 36, height: phone ? 32 : 36 }} />
          </span>
          <span className="ul">{data.artists[x.id]?.name ?? x.name}</span>
        </button>
      ))}
    </div>
  )
  const like = <HeadIb label={allLiked ? 'Unlike every song' : 'Like every song'} icon={allLiked ? 'favorite-fill' : 'favorite'} fx="heart" on={allLiked} color={allLiked ? 'var(--blue)' : 'var(--ink)'} onClick={likeAll} />
  const more = <MoreButton what="album" target={{ kind: 'album', albumId: id }} />
  const shuffle = <ShuffleChip onClick={() => playList(ids, context, { shuffle: true })} />
  const download = dl.available && <HeadIb label={pinned ? 'Remove download' : 'Download'} icon={pinned ? 'download_done' : 'download'} on={pinned} onClick={() => (pinned ? downloadsStore.removeAlbum(id) : downloadsStore.pin('album', id))} />
  const heard = at >= 0 ? <Heard songs={songs} at={at} /> : null

  const rows = (
    <>
      {!info.tracks.length && <p style={sx('margin: 40px 0; color: var(--q); font-size: 17px')}>No songs found. Drive has no files for this album right now.</p>}
      {discs.map((d) => (
        <Fragment key={d}>
          {discs.length > 1 && <h2 className="mm-disc">Disc {d}</h2>}
          {info.tracks.map((t, i) =>
            (t.disc || 1) !== d ? null : (
              <SongRow
                key={t.id}
                kind="atr"
                n={t.track ?? i + 1}
                track={t}
                title={t.title}
                sub={t.artist !== a.artist ? t.artist : undefined}
                phoneSub={[t.artist !== a.artist ? t.artist : null, t.duration ? formatTime(t.duration) : null].filter(Boolean).join(', ')}
                cols={[(counts.get(t.id) ?? 0).toLocaleString('en-US')]}
                current={i === at}
                playing={ctx.playing}
                onPlay={() => (i === at ? playerStore.toggle() : playList(ids, context, { start: i }))}
                target={{ kind: 'track', trackId: t.id }}
              />
            ),
          )}
        </Fragment>
      ))}
    </>
  )
  const dlist = (
    <dl className={cx('afacts', phone && 'pfa')}>
      {list.map(([l, v]) => (
        <div key={l}>
          <dt>{l}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )

  if (phone)
    return (
      <div className="ppg pin">
        <BigCover pic={pic} col={col} innerRef={ref} />
        <h1 className="ph1">{a.title}</h1>
        {who}
        <p className="pfx">
          {facts}, <span style={{ color: 'var(--blue)' }}>{quality}</span>
        </p>
        <div className="pac">
          <PlayRound on={ctx.playing} title={a.title} onClick={play} />
          {shuffle}
          <span style={{ flex: 1 }} />
          {download}
          {like}
          {more}
        </div>
        {heard && (
          <p className="psb" style={{ marginTop: 14 }}>
            {heard}
          </p>
        )}
        <div style={{ marginTop: 22 }}>{rows}</div>
        {dlist}
        {others.length > 0 && (
          <section className="psec">
            <div className="psh">
              <h2>More by {a.artist}</h2>
              <button type="button" className="plk" onClick={() => go(artistHref(a.artistId))}>
                Artist
              </button>
            </div>
            <div className="phs">
              {others.map((x) => (
                <div key={x.id} style={{ width: 148 }}>
                  <AlbumCards c={data} albums={[x]} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 24 }}>
      <div style={sx('position: relative; z-index: 3; display: flex; align-items: flex-end; gap: 48px')}>
        <BigCover pic={pic} col={col} innerRef={ref} />
        <div style={sx('flex: 1; min-width: 0; padding-bottom: 4px')}>
          <h1 style={{ margin: '0 0 0 -3px', fontSize: a.title.length > 22 ? 56 : 72, lineHeight: 1.08, fontWeight: 400, letterSpacing: '-.03em', textWrap: 'balance' }}>{a.title}</h1>
          {who}
          <p style={sx('margin: 8px 0 0; color: var(--q); font-size: 17px')}>
            {facts}, <span style={{ color: 'var(--blue)' }}>{quality}</span>
          </p>
          <div style={sx('display: flex; align-items: center; gap: 12px; margin-top: 28px')}>
            <PlayRound on={ctx.playing} title={a.title} onClick={play} />
            {shuffle}
            {like}
            {more}
            {heard && <span style={sx('margin-left: 8px; color: var(--q); font-size: 16px; font-variant-numeric: tabular-nums')}>{heard}</span>}
          </div>
        </div>
      </div>
      <div style={sx('display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 72px; align-items: start; margin-top: 48px')}>
        <div>
          <RowHead kind="atr" cols={[['#'], ['Title'], ['Plays', true], [''], ['Length', true], ['']]} />
          {rows}
        </div>
        {dlist}
      </div>
      {others.length > 0 && (
        <section style={{ marginTop: 72 }}>
          <div style={sx('display: flex; align-items: baseline; margin-bottom: 24px')}>
            <h2 style={sx('flex: 1; margin: 0; font-size: 28px; line-height: 1.2; font-weight: 450')}>More by {a.artist}</h2>
            <button type="button" className="ib" onClick={() => go(artistHref(a.artistId))} style={sx('height: 40px; margin: -8px -14px -8px 0; padding: 0 14px; border-radius: 20px; background: none; color: var(--blue); font-size: 16px')}>
              Go to artist
            </button>
          </div>
          <div style={sx('display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 24px; align-items: start')}>
            <AlbumCards c={data} albums={others.slice(0, 14)} />
          </div>
        </section>
      )}
    </div>
  )
}
