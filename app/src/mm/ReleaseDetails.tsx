/** A release's details: what you have of it, its songs with previews, and its links. */
import { useEffect, useMemo, useState } from 'react'
import { canPreview, mapPreviews, openExternal, sourceLink, useDzPreviews, type ReleaseActions } from '../pages/releases/parts'
import { playList, useNowPlaying } from '../pages/library/playback'
import { typeWord } from '../pages/releases/relText'
import { formatTime } from '../components/ui'
import { bandcampSearchUrl } from '../lib/musicbrainz'
import { albumHref, artistHref, go } from '../shell/routes'
import { useOnline } from '../state/downloads'
import { tracksByAlbum, type Catalogue } from '../state/library'
import { playerStore, usePlayer } from '../state/player'
import { togglePreview, usePreview } from '../state/preview'
import { releasesStore, useReleases } from '../state/releases'
import { countdown, isOwned, linkCandidates, trackMatches, type FeedItem } from '../state/releaseViews'
import { Eq3, Ib, Picture, Sym, cx, sx } from './kit'
import { Popup } from './Popup'
import { Say, useRelease } from './Releases'
import { fullDate, relPic, songsText } from './release'
import { agoText } from './rows'

const H2 = sx('margin: 0 0 10px; font-size: 20px; line-height: 1.2; font-weight: 450')
const FLAT = sx('white-space: nowrap; flex: none')

interface Song {
  title: string
  /** your copy */
  trackId?: string
  len?: number | null
  preview?: { key: string; url: string }
}

export function Details({ item, c, act, onClose }: { item: FeedItem; c: Catalogue; act: ReleaseActions; onClose: () => void }) {
  const online = useOnline()
  const { doc, loadingDetail } = useReleases()
  const id = item.rel.id
  useEffect(() => {
    void releasesStore.ensureDetail(id, 10)
    void releasesStore.ensureLinks(item.mbid, 5)
  }, [id, item.mbid])

  const p = useRelease(item, online)
  const pv = usePreview()
  const player = usePlayer()
  const now = useNowPlaying()
  const lib = item.status === 'lib'
  const own = isOwned(item.status)
  const album = item.match?.albumId ? c.albums[item.match.albumId] : null
  const previews = useDzPreviews(item, online && canPreview(item))
  const matches = useMemo(() => (lib ? [] : trackMatches(c, item)), [c, item, lib])

  const songs = useMemo<Song[]>(() => {
    if (lib) return ((item.match?.albumId && tracksByAlbum(c).get(item.match.albumId)) || (item.match?.trackIds ?? []).map((x) => c.tracks[x]).filter(Boolean)).map((t) => ({ title: t.title, trackId: t.id, len: t.duration }))
    const mb = item.detail?.tracks ?? []
    const dz = previews.state === 'ok' ? previews.dz : null
    const map = dz ? (mb.length ? mapPreviews(mb, dz) : dz.tracks.map((_, j) => j)) : []
    const mine = new Map(matches.map((m) => [m.index, m.trackId]))
    return (mb.length ? mb : (dz?.tracks.map((t) => [t.t, t.d] as [string, number | null]) ?? [])).map(([title, len], i) => {
      const j = map[i]
      const url = j != null ? dz?.tracks[j]?.p : null
      return { title, trackId: mine.get(i), len, preview: url ? { key: `${id}#${j}`, url } : undefined }
    })
  }, [lib, item, c, previews, matches, id])
  const ownIds = songs.flatMap((s) => (s.trackId ? [s.trackId] : []))
  const playSong = (s: Song) => playList(ownIds, { kind: 'album', id: album?.id, label: album?.title ?? item.rel.t }, { start: ownIds.indexOf(s.trackId!) })
  const loading = !songs.length && (loadingDetail.includes(id) || previews.state === 'loading')

  const heard = previews.state === 'ok'
  const have = item.total ? `${item.have} of ${item.total} songs are` : `${item.have} ${item.have === 1 ? 'song is' : 'songs are'}`
  const text = item.upcoming
    ? `${item.status === 'pre' ? `${have} already in your library. The rest: ` : ''}${item.rel.date.split('-').length < 3 ? `Out in ${fullDate(item)}` : `Out ${countdown(item).toLowerCase()}`}.${songs.length || loading ? '' : ' The songs are not known yet.'}`
    : item.status === 'acq'
      ? 'You said you have it. Material Music is looking for it in your library.'
      : lib
        ? `You have all of it${album && album.title !== item.rel.t ? `, as ${album.title}` : ''}. It plays in full from your library.`
        : own
          ? `${have} already in your library. They play in full${heard ? ', the rest as previews' : ''}.`
          : `${item.status === 'seen' ? 'You have seen this one. ' : ''}${ownIds.length ? `${ownIds.length === 1 ? 'One song' : `${ownIds.length} songs`} from this release ${ownIds.length === 1 ? 'is' : 'are'} already in your library.` : `Nothing from ${item.status === 'seen' ? 'it' : 'this release'} is in your library.`}${heard ? ' You can listen to 30 seconds of each song.' : ''}`

  const owner = item.owners[0]
  const links = doc.links[item.mbid]
  const list: [string, string][] = [
    [sourceLink(id).label, sourceLink(id).url],
    ['Bandcamp', links?.bandcamp ?? bandcampSearchUrl(owner?.name ?? item.rel.a, item.rel.t)],
    ...(links?.homepage ? ([['Artist’s site', links.homepage]] as [string, string][]) : []),
  ]
  const line = [typeWord(item), fullDate(item), songsText(item), item.detail?.label].filter(Boolean).join(', ')
  const chip = (label: string, icon: string | null, onClick: () => void) => (
    <button type="button" className="chip" onClick={onClick} style={FLAT}>
      {icon && <Sym name={icon} size={22} />}
      {label}
    </button>
  )

  return (
    <Popup label={item.rel.t} scrim className="dsheet" onClose={onClose} style={{ zIndex: 5, top: 88, left: 0, right: 0, bottom: 'auto', margin: '0 auto', width: 780, maxWidth: 'calc(100% - 48px)', height: 'auto', maxHeight: 'min(840px, calc(100% - 216px))', transformOrigin: '50% 40%' }}>
      <span style={{ position: 'absolute', zIndex: 1, right: 14, top: 14 }}>
        <Ib label="Close" icon="close" onClick={onClose} />
      </span>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '28px 28px 24px' }}>
        <div className="mm-dh">
          <Picture pic={relPic(item, c, 500)} r="24px" className="mm-dc" style={{ width: undefined, aspectRatio: undefined }} />
          <div style={{ flex: 1, minWidth: 0 }} className="mm-dt">
            <h2>{item.rel.t}</h2>
            <p style={sx('margin: 6px 0 0; font-size: 18px')}>
              {owner && !item.external ? (
                <button type="button" className="arl" onClick={() => go(artistHref(owner.id))}>
                  {item.rel.a}
                </button>
              ) : (
                item.rel.a
              )}
            </p>
            <p style={sx('margin: 4px 0 0; color: var(--q); font-size: 15px; line-height: 1.4')}>{line}</p>
            {(!item.upcoming || own) && (
              <div style={sx('margin-top: 14px; font-size: 16px')}>
                <Say it={item} />
              </div>
            )}
            <p style={sx('margin: 6px 0 0; font-size: 16px; line-height: 1.45')}>{text}</p>
          </div>
        </div>
        <div style={sx('display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px')}>
          {(!item.upcoming || own) && (
            <button type="button" className="chip lead pvb" onClick={p.go} aria-label={p.aria} disabled={p.off} aria-busy={p.busy || undefined} style={sx('width: 128px; min-height: 48px; padding: 0 16px 0 12px; gap: 8px; border-radius: 22px; flex: none')}>
              <b aria-hidden="true" style={{ width: `${p.pct}%` }} />
              <Sym name={p.icon} size={22} />
              {p.label}
            </button>
          )}
          {item.upcoming && (
            <button type="button" className={cx('chip', !own && 'lead')} data-fx="pop" onClick={() => act.remind(item)} aria-pressed={item.reminded}>
              <Sym name={item.reminded ? 'notifications_active-fill' : 'notifications'} size={22} />
              {item.reminded ? 'Reminder on' : 'Remind me'}
            </button>
          )}
          {own && album && chip('Open album', null, () => go(albumHref(album.id)))}
          {!item.upcoming && (item.status === 'new' || item.status === 'seen' || item.status === 'part') && chip('I’ve got it', 'library_add_check', () => act.got(item))}
          {!item.upcoming && item.status === 'new' && chip('Mark as seen', 'check', () => act.toggleSeen(item))}
          {!item.upcoming && item.status === 'seen' && chip('Mark as new', 'undo', () => act.toggleSeen(item))}
          {item.status === 'acq' && chip('Stop looking', null, () => act.got(item))}
          {chip('Dismiss', null, () => act.dismiss(item))}
        </div>
        {item.status === 'acq' && <Which item={item} c={c} act={act} />}
        {songs.length > 0 && (
          <section style={{ marginTop: 32 }}>
            <h2 style={H2}>Songs</h2>
            {songs.map((s, i) => {
              const cur = s.trackId ? now.id === s.trackId : !!s.preview && pv.key === s.preview.key
              const on = cur && (s.trackId ? player.playing : true)
              const dead = !s.trackId && !s.preview
              const press = () => (s.trackId ? (cur ? playerStore.toggle() : playSong(s)) : s.preview && togglePreview(s.preview.key, s.preview.url))
              return (
                <button key={i} type="button" className={cx('nv trow', cur && 'sel')} onClick={press} disabled={dead} aria-label={`${s.trackId ? 'Play' : dead ? '' : 'Preview'} ${s.title}`.trim()}>
                  <span style={sx('color: var(--q); text-align: right')}>{i + 1}</span>
                  <span className="mm-1" style={{ fontSize: 18 }}>
                    {on && <Eq3 style={{ marginRight: 10 }} />}
                    {s.title}
                  </span>
                  <span style={sx('display: flex; align-items: center; gap: 8px; color: var(--q)')}>
                    {!dead && <Sym name={s.trackId ? 'library_add_check' : cur ? 'stop-fill' : 'play_arrow-fill'} size={20} />}
                    {s.trackId ? 'In library' : dead ? '' : 'Preview'}
                  </span>
                  <span style={sx('color: var(--q); text-align: right; font-variant-numeric: tabular-nums')}>{s.trackId || dead ? (s.len ? formatTime(s.len) : '') : '0:30'}</span>
                </button>
              )
            })}
          </section>
        )}
        <section style={{ marginTop: 32 }}>
          <h2 style={H2}>Links</h2>
          <div style={sx('display: flex; flex-wrap: wrap; gap: 12px')}>
            {list.map(([l, u]) => (
              <button key={l} type="button" className="chip" disabled={!online} onClick={() => openExternal(u)} style={FLAT}>
                <Sym name="open_in_new" size={20} />
                {l}
              </button>
            ))}
          </div>
        </section>
      </div>
    </Popup>
  )
}

/** While it is looking: the same release may be in the library under another title or artist. */
function Which({ item, c, act }: { item: FeedItem; c: Catalogue; act: ReleaseActions }) {
  const [q, setQ] = useState('')
  const near = useMemo(() => linkCandidates(c, item), [c, item])
  const f = q.trim().toLowerCase()
  const list = f ? Object.values(c.albums).filter((a) => `${a.title} ${a.artist}`.toLowerCase().includes(f)) : near
  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={H2}>Which one is it?</h2>
      <p style={sx('margin: -4px 0 18px; color: var(--q); font-size: 16px')}>Pick the album in your library and Material Music links them.</p>
      <label className="mm-find" style={{ margin: '0 0 12px' }}>
        <Sym name="search" size={22} />
        <span className="vh">Search your albums</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your albums" autoComplete="off" />
      </label>
      <div style={sx('display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px')}>
        {list.slice(0, 6).map((a, i) => (
          <button key={a.id} type="button" className="uprow rpick" onClick={() => act.linkTo(item, a.id)} aria-label={`Link to ${a.title}`}>
            <Picture pic={{ fileId: a.cover, icon: 'album' }} r="14px" style={{ width: 56, height: 56, flex: 'none' }} />
            <span style={sx('flex: 1; min-width: 0; line-height: 1.3')}>
              <span className="mm-1" style={{ fontSize: 17 }}>
                {a.title}
              </span>
              <span className="mm-1" style={sx('color: var(--q); font-size: 15px')}>
                {[a.artist, a.addedAt ? `added ${agoText(a.addedAt).replace(/^(Today|Yesterday)/, (x) => x.toLowerCase())}` : ''].filter(Boolean).join(', ')}
              </span>
            </span>
            {!i && !f && <span style={sx('color: var(--blue); font-size: 15px')}>Closest</span>}
          </button>
        ))}
        {!list.length && <p style={sx('margin: 4px 0; font-size: 17px')}>{f ? 'No album with that name.' : 'No albums by this artist in your library.'}</p>}
      </div>
    </section>
  )
}
