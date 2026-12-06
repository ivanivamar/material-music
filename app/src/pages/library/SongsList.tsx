/**
 * Library → Songs: the whole catalogue as DS song rows (cover, title, artist, album, like, time, more),
 * windowed so thousands of songs scroll smoothly. Double-click (tap on the phone) plays the list from there.
 */
import { LikeButton } from '../../components/LikeButton'
import { ListHead, ListWindow, RowCover, SongRow } from '../../components/list/SongList'
import { formatTime } from '../../components/ui'
import { actions, trackDrag } from '../../actions/actions'
import { albumHref, artistHref } from '../../shell/routes'
import type { Catalogue, Track } from '../../state/library'
import { useLikedIndex } from '../../state/likes'
import { playList, useContextState } from './playback'

export function LibrarySongs({ c, tracks, phone }: { c: Catalogue; tracks: Track[]; phone: boolean }) {
  const ctx = useContextState('library', 'songs')
  const liked = useLikedIndex()
  const ids = tracks.map((t) => t.id)
  const context = { kind: 'library' as const, id: 'songs', label: 'Library · Songs' }
  if (!tracks.length) return <p className="sn-t-body sn-t-muted">No songs match those filters.</p>
  return (
    <div className="sn-tracklist">
      {!phone && <ListHead colA="Album" />}
      <ListWindow
        groups={[{ key: 'all', label: '', items: tracks }]}
        rowH={56}
        headH={0}
        topOffset={phone ? 160 : 230}
        renderHead={() => null}
        renderRow={(t, i) => (
          <SongRow
            phone={phone}
            art={<RowCover fileId={c.albums[t.albumId]?.cover} />}
            title={t.title}
            sub={
              <a href={artistHref(t.artistId)} onClick={(e) => e.stopPropagation()}>
                {t.artist}
              </a>
            }
            colA={
              phone ? undefined : (
                <a className="sn-link" href={albumHref(t.albumId)}>
                  {c.albums[t.albumId]?.title}
                </a>
              )
            }
            like={<LikeButton trackId={t.id} size="sm" />}
            liked={liked.ids.has(t.id)}
            time={t.duration ? formatTime(t.duration) : '—'}
            meta={phone && t.duration ? formatTime(t.duration) : undefined}
            current={ctx.active && ctx.currentId === t.id}
            playing={ctx.playing}
            onPlay={() => playList(ids, context, { start: i })}
            onMore={(e) => actions.menu({ kind: 'track', trackId: t.id }, e)}
            phoneTarget={{ kind: 'track', trackId: t.id }}
            rowProps={phone ? undefined : trackDrag(() => [t.id], `${t.title} · ${t.artist}`)}
          />
        )}
      />
    </div>
  )
}
