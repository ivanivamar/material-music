/**
 * Mix page `#/mix/<id>` (Material redesign, HomeMaterial.dc.html page=mix): read-only (no reorder, no
 * remove; rows still drag onto a sidebar playlist).
 *
 *   ← Home · Made for you
 *   [neutral header card: tilted mix cover · DAILY MIX 1 · REFRESHES DAILY (mix hue) · title · the "why"
 *    line · 50 songs · 3 hr 12 min · 9 new to you · cookie Play 80]
 *   Shuffle · Save as playlist                         🔒 Read-only · next refresh tomorrow 06:00
 *   [surface list: #  Title  Album  Quality  Last played  ⏱]
 *
 * Save as playlist copies today's songs into a normal playlist "<title> · 19 Oct".
 * Phone offline: only downloaded songs play; the others are greyed (cloud icon), the count line says
 * "32 OF 50 OFFLINE". An id that isn't in today's set (mixes refresh at 06:00) → "This mix has been
 * refreshed" + today's mixes.
 */
import { useMemo, useState, type ReactNode } from 'react'
import type React from 'react'
import { Art, Empty, IconButton, OfflineBanner, Shelf, SideHeader, useToast } from '../../components/ui'
import { actions, trackDrag } from '../../actions/actions'
import { mixDay } from '../../lib/mixing'
import { artistHref, go, playlistHref } from '../../shell/routes'
import { useDj } from '../../state/dj'
import { useDownloads } from '../../state/downloads'
import { useGenres } from '../../state/genres'
import { useHistory, type Play } from '../../state/history'
import { useLibrary, type Catalogue, type Track } from '../../state/library'
import { playableSet, playMix, seenMix, useMixSet, type MixPlan, type MixSet } from '../../state/mixes'
import { playerStore, usePlayer } from '../../state/player'
import { playlistsStore } from '../../state/playlists'
import { useLikedIndex } from '../../state/likes'
import { useIsPhone } from '../../state/viewport'
import { MixCard, mixArt } from '../home/cards'
import { useMadeForYou } from '../../state/madeForYou'
import { hideFromDayMix, nextUpdateLabel, type DayMix } from '../../state/daymix'
import { DISC_ID, type DiscoveryMix } from '../../state/discovery'
import { ListHead, RowCover, SongRow } from '../../components/list/SongList'
import { fmtClock, usePlayCounts, type ListSong } from '../../components/list/listUtils'
import { LikeButton } from '../../components/LikeButton'
import { DiscoveryPending, DiscoveryView } from './DiscoveryView'
import { askStore } from '../../ask/askStore'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY = 86_400_000



export function useTodayMixes(): MixSet | null {
  const { data } = useLibrary()
  const history = useHistory()
  const genres = useGenres()
  const dj = useDj()
  const today = useMixSet([data, history.plays, genres.doc, dj.doc.songPenalties, mixDay(Date.now()).key])
  // the Day mix and Discovery lead, as on Home
  return useMadeForYou(today).set
}

export function MixPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const set = useTodayMixes()
  if (!data) return null
  // the shell's back arrow leads home; nothing extra on the page
  const backBtn = null
  if (!set) return <Empty icon="auto_awesome" title="Mixing…" />
  const mix = set.items.find((m) => m.id === id)
  if (mix?.kind === 'disc') return <DiscoveryView c={data} mix={mix as DiscoveryMix} backBtn={backBtn} />
  if (!mix && id === DISC_ID) return <DiscoveryPending backBtn={backBtn} />
  if (!mix) return <Expired c={data} id={id} set={set} backBtn={backBtn} />
  return <MixView c={data} mix={mix} />
}

const KIND_KICKER = { daily: 'Daily mix', deep: 'Deep cuts · never played', redis: 'Rediscover · loved, not lately', day: 'Day mix · updates through the day', disc: 'Discovery · previews · refreshes Monday' } as const

function MixView({ c, mix }: { c: Catalogue; mix: MixPlan }) {
  const phone = useIsPhone()
  const toast = useToast()
  const p = usePlayer()
  const history = useHistory()
  useDownloads() // offline state changes re-render
  const allowed = playableSet(c)
  const tracks = mix.trackIds.map((id) => c.tracks[id]).filter((t): t is Track => !!t)
  const seconds = tracks.reduce((s, t) => s + (t.duration ?? 0), 0)
  const offline = allowed ? tracks.filter((t) => allowed.has(t.id)).length : null
  const last = useMemo(() => lastPlays(history.plays), [history.plays])
  const active = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === mix.id
  const playing = active && p.playing
  const curId = active ? p.queue[p.index] : null
  const day = mixDay(Date.now())
  const dayPlan = mix.kind === 'day' ? (mix as DayMix).day : null
  const nextRefresh = dayPlan ? nextUpdateLabel(dayPlan.slot) : new Date(day.next).toDateString() === new Date(Date.now() + DAY).toDateString() ? 'tomorrow 06:00' : 'today 06:00'
  const [saved, setSaved] = useState(false)
  const counts = usePlayCounts()
  const likedIx = useLikedIndex()
  const fresh = (t: Track) => mix.kind !== 'redis' && !last.has(t.id)
  const songs: ListSong[] = tracks.map((t) => ({ id: t.id, len: t.duration || 0 }))
  const current = curId ? tracks.findIndex((t) => t.id === curId) : -1

  const save = () => {
    const d = new Date()
    const name = dayPlan ? `Day mix · ${dayPlan.slot.weekday} ${dayPlan.slot.label} · ${d.getDate()} ${MONTHS[d.getMonth()]}` : `${mix.title} · ${d.getDate()} ${MONTHS[d.getMonth()]}`
    const pid = playlistsStore.create(name, tracks.map((t) => t.id))
    setSaved(true)
    toast.show({ icon: 'check', text: `Saved as ‘${name}’`, action: { label: 'Open', onClick: () => go(playlistHref(pid)) } })
  }
  const playFrom = (t: Track) => {
    if (allowed && !allowed.has(t.id)) return
    if (curId === t.id) return playerStore.toggle()
    playMix(mix, { startId: t.id })
  }
  const playAll = () => (active ? playerStore.toggle() : playMix(mix))
  const hideRow = (t: Track) => {
    hideFromDayMix(t.id)
    toast.show({ icon: 'check', text: `‘${t.title}’ won’t be in your Day mix for a month.`, action: { label: 'Undo', onClick: () => hideFromDayMix(t.id, false) } })
  }
  const menu = (e: React.MouseEvent) => actions.menu({ kind: 'tracks', trackIds: tracks.map((t) => t.id), label: mix.title }, e)

  const kicker = mix.kind === 'daily' ? `Daily Mix ${mix.n ?? ''} · refreshes daily` : KIND_KICKER[mix.kind]

  const fmtHM = (sec: number) => {
    const m = Math.round(sec / 60)
    return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} minutes`
  }
  const title = dayPlan ? dayPlan.phrase : mix.title
  const newCount = tracks.filter(fresh).length
  const expires = dayPlan ? `Next update ${nextRefresh}` : `Refreshes ${nextRefresh}`
  const why = (t: Track) => {
    if (fresh(t)) return 'New to you'
    if (likedIx.ids.has(t.id)) return 'Liked'
    const n = counts.get(t.id) ?? 0
    return n === 1 ? 'Played once' : `Played ${n} times`
  }
  const buttons = (
    <>
      <IconButton icon={saved ? 'playlist_add_check' : 'playlist_add'} label={saved ? 'Saved' : 'Save as playlist'} variant="filled" pressed={saved} onClick={save} />
      <IconButton icon={playing ? 'pause' : 'play_arrow'} label={playing ? 'Pause' : 'Play'} variant="play-lg" onClick={playAll} />
      <IconButton icon="shuffle" label="Shuffle" variant="filled" onClick={() => playMix(mix, { shuffle: true })} />
      <IconButton icon="auto_awesome" label="Refine with Ask Sonnar" variant="filled" onClick={() => askStore.refineMix(title, mix.trackIds)} />
      <IconButton icon="more_vert" label="More" variant="filled" more onClick={(e) => actions.menu({ kind: 'mix', mixId: mix.id }, e.currentTarget)} />
    </>
  )
  const tags = dayPlan && dayPlan.tags.some((t) => t.genre) && (
    <div className="sn-pl-rules">
      {dayPlan.tags
        .filter((t) => t.genre)
        .map((t) => (
          <span key={t.label} className="sn-pl-rule">
            {t.label}
          </span>
        ))}
    </div>
  )
  const list = (
    <div className="sn-tracklist" role="list">
      {!phone && <ListHead colA="Why it’s here" />}
      {tracks.map((t, i) => {
        const unavailable = !!allowed && !allowed.has(t.id)
        const album = c.albums[t.albumId]
        const artist = (
          <a href={artistHref(t.artistId)} draggable={false} onClick={(e) => e.stopPropagation()}>
            {t.artist}
          </a>
        )
        return (
          <SongRow
            key={t.id}
            phone={phone}
            n={String(i + 1)}
            art={<RowCover fileId={album?.cover} />}
            isNew={fresh(t)}
            title={t.title}
            sub={
              phone ? (
                <>
                  {artist} · {why(t).toLowerCase()}
                </>
              ) : (
                artist
              )
            }
            liked={likedIx.ids.has(t.id)}
            colA={why(t)}
            like={<LikeButton trackId={t.id} size="sm" />}
            time={t.duration ? fmtClock(t.duration) : '—'}
            current={curId === t.id}
            playing={playing}
            played={current >= 0 && i < current}
            dim={unavailable}
            onPlay={() => playFrom(t)}
            onMore={(e) => actions.menu({ kind: 'track', trackId: t.id }, e)}
            phoneTarget={{ kind: 'track', trackId: t.id }}
            end={dayPlan && !phone ? <IconButton icon="visibility_off" label="Not in my Day mix" size="sm" className="sn-track-more" onClick={(e) => (e.stopPropagation(), hideRow(t))} /> : undefined}
            rowProps={phone ? undefined : (trackDrag(() => [t.id], `${t.title} · ${t.artist}`) as never)}
          />
        )
      })}
    </div>
  )

  const header = (
    <SideHeader
      art={<Art {...mixArt(mix)} variant="header" />}
      kicker={kicker}
      title={title}
      meta={mix.why || undefined}
      stats={[`${tracks.length} songs`, fmtHM(seconds), newCount ? `${newCount} new to you` : null].filter(Boolean).join(' • ')}
      progress={undefined}
      facts={[['', dayPlan ? expires : `${expires} · save it to keep it`]]}
      actions={buttons}
    />
  )
  const main = (
    <>
      {tags}
      {offline !== null && <OfflineBanner meta={`${offline} of ${tracks.length}`} />}
      {list}
    </>
  )
  void songs
  void menu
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


function lastPlays(plays: readonly Play[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const p of plays) if (p.at > (m.get(p.trackId) ?? 0)) m.set(p.trackId, p.at)
  return m
}


function Expired({ c, id, set, backBtn }: { c: Catalogue; id: string; set: MixSet; backBtn: ReactNode }) {
  const seen = seenMix(id)
  const was = seen ? `${seen.kind === 'daily' && seen.n ? `Daily Mix ${seen.n}` : seen.title} from ${fmtDay(seen.day)}` : null
  const body = `Daily Mixes are rebuilt every morning from what you've been playing.${was ? ` This link was for ${was}.` : ''} Save a mix as a playlist to keep it.`
  return (
    <>
      {backBtn}
      <Empty icon="autorenew" title="This mix has been refreshed" body={body} />
      {set.items.length > 0 && (
        <Shelf title="Today’s mixes" strap="Updated today">
          {set.items.map((m) => (
            <MixCard key={m.id} c={c} mix={m} />
          ))}
        </Shelf>
      )}
    </>
  )
}

function fmtDay(key: string): string {
  const [, m, d] = key.split('-').map(Number)
  return `${d} ${MONTHS[(m ?? 1) - 1]}`
}
