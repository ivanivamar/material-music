/** A mix made for you: read only, made again every day. Discovery is a page of its own (Discovery.tsx). */
import { useMemo, useState } from 'react'
import { usePlayCounts } from '../components/list/listUtils'
import { useToast } from '../components/ui'
import { mixDay } from '../lib/mixing'
import { playsText } from '../lib/topLists'
import { go, playlistHref } from '../shell/routes'
import { nextUpdateLabel, type DayMix } from '../state/daymix'
import { useDownloads } from '../state/downloads'
import { useHistory } from '../state/history'
import { useLibrary, type Catalogue, type Track } from '../state/library'
import { useLikedIndex } from '../state/likes'
import { playMix, playableSet, type MixPlan, type MixSet } from '../state/mixes'
import { playerStore, usePlayer } from '../state/player'
import { playlistsStore, usePlaylists } from '../state/playlists'
import { useIsPhone } from '../state/viewport'
import { Carousel } from './Carousel'
import { Chip, Pb, Sym, sx } from './kit'
import { MixCard, mixSaveName, mixText, useTodayMixes } from './mixCards'
import { MixHead, useMixHead } from './MixHead'
import { Blank, MoreButton, PlayRound, ShuffleChip } from './pageParts'
import { AlbumName, ArtistNames, RowHead, SongRow, atText, lengthText, midnight, songsN } from './rows'

export function MixPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const { set } = useTodayMixes()
  if (!data) return null
  if (!set) return <Blank title="Making your mixes" text="This takes a moment." />
  const mix = set.items.find((m) => m.id === id)
  return mix ? <View c={data} m={mix} /> : <Gone c={data} set={set} />
}

const KIND: Record<MixPlan['kind'], string> = { day: 'Day mix', disc: 'Discovery', daily: 'Daily mix', deep: 'Never played', redis: 'Loved, not lately', month: 'Playlist of the month', year: 'Playlist of the year' }
/** mix and the songs in it → the playlist it was saved as, while the app is open */
const savedAs = new Map<string, string>()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function View({ c, m }: { c: Catalogue; m: MixPlan }) {
  const phone = useIsPhone()
  const toast = useToast()
  const p = usePlayer()
  const lists = usePlaylists()
  const counts = usePlayCounts()
  const liked = useLikedIndex()
  const { plays } = useHistory()
  useDownloads() // what is on this phone can change
  const [, again] = useState(0)
  const allowed = playableSet(c)
  const tracks = m.trackIds.map((id) => c.tracks[id]).filter((t): t is Track => !!t)
  const here = allowed ? tracks.filter((t) => allowed.has(t.id)).length : tracks.length
  const last = useMemo(() => {
    const at = new Map<string, number>()
    for (const x of plays) if (x.at > (at.get(x.trackId) ?? 0)) at.set(x.trackId, x.at)
    return at
  }, [plays])
  const current = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === m.id
  const playing = current && p.playing
  const nowId = current ? p.queue[p.index] : null
  const day = m.kind === 'day' ? (m as DayMix).day : null
  const top = m.top
  const title = mixText(m)[0]
  const play = () => (current ? playerStore.toggle() : playMix(m))
  useMixHead(c, m, title, playing, here ? play : undefined)

  const fresh = tracks.filter((t) => !last.has(t.id)).length
  const next = top ? (top.done ? `finished on ${top.lastDay}` : `changes every day until ${top.lastDay}`) : day ? `next one at ${nextUpdateLabel(day.slot)}` : `new ${m.kind === 'daily' ? 'one' : 'ones'} ${atText(mixDay(Date.now()).next)}`
  const facts = [KIND[m.kind], allowed ? `${here} of ${tracks.length} songs on this phone` : songsN(tracks.length), lengthText(tracks.reduce((s, t) => s + (t.duration ?? 0), 0)), fresh && !top && m.kind !== 'deep' && m.kind !== 'redis' ? `${fresh} new to you` : '', next].filter(Boolean).join(', ')

  const why = (t: Track): [string, boolean] => {
    // the phone has no room for the month
    if (top) return [phone ? playsText(top, t.id).split(',')[0] : playsText(top, t.id), false]
    const at = last.get(t.id)
    if (m.kind === 'redis' && at) {
      const d = new Date(at)
      return [`Not since ${d.toLocaleDateString('en-GB', { month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? null : { year: 'numeric' }) })}`, false]
    }
    if (!at) return [m.kind === 'deep' ? 'Never played' : 'New to you', m.kind !== 'deep']
    if (liked.ids.has(t.id)) return ['Liked', false]
    const n = counts.get(t.id) ?? 1
    return [n === 1 ? 'Played once' : `Played ${n.toLocaleString('en-US')} times`, false]
  }

  // the Day mix changes through the day: another set of songs can be saved again
  const key = `${m.id}|${day?.slot.key ?? new Date(midnight(Date.now())).toDateString()}`
  const saved = lists.byId.has(savedAs.get(key) ?? '') ? savedAs.get(key)! : null
  const save = () => {
    if (saved) return go(playlistHref(saved))
    const name = top ? mixSaveName(m) : `${day ? `Day mix, ${cap(day.slot.weekday)} ${day.slot.label}` : title}, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`
    const pid = playlistsStore.create(name, tracks.map((t) => t.id))
    savedAs.set(key, pid)
    again((n) => n + 1)
    toast.show({ icon: 'check', text: `Saved as ${name}`, action: { label: 'Undo', onClick: () => (savedAs.delete(key), playlistsStore.remove(pid), again((n) => n + 1)) } })
  }
  const saveText = saved ? 'Open the playlist' : 'Save as playlist'
  const saveIcon = saved ? 'playlist_add_check' : 'playlist_add'
  const more = <MoreButton what="mix" target={{ kind: 'mix', mixId: m.id, page: true }} />

  return (
    <MixHead
      m={m}
      c={c}
      title={title}
      why={m.why && `${m.why.replace(/[.\s]+$/, '').replace(/'/g, "’")}.`}
      facts={facts}
      buttons={
        <>
          {here > 0 && (
            <>
              <PlayRound on={playing} title={title} onClick={play} />
              <ShuffleChip onClick={() => playMix(m, { shuffle: true })} />
            </>
          )}
          {!phone && (
            <Chip data-fx="pop" onClick={save} style={sx('white-space: nowrap; flex: none')}>
              <Sym name={saveIcon} size={22} />
              {saveText}
            </Chip>
          )}
        </>
      }
      end={
        <>
          {phone && <Pb label={saveText} icon={saveIcon} size={26} fx="pop" onClick={save} />}
          {more}
        </>
      }
    >
      <div className={top?.kind === 'year' && !phone ? 'mtp' : undefined} style={{ marginTop: phone ? 18 : 44 }}>
        {!phone && <RowHead kind="lrw" cols={[[''], ['#'], [''], ['Title'], ['Album'], [top ? `Plays in ${top.title}` : 'Why it’s here'], [''], ['Length', true], ['']]} />}
        {tracks.map((t, i) => {
          const off = !!allowed && !allowed.has(t.id)
          const [text, blue] = why(t)
          const al = c.albums[t.albumId]
          return (
            <SongRow
              key={t.id}
              kind="lrw"
              n={i + 1}
              track={t}
              title={t.title}
              sub={<ArtistNames track={t} />}
              phoneSub={
                <>
                  {t.artist}, <span style={{ color: blue && !off ? 'var(--blue)' : undefined }}>{off ? 'not on this phone' : text.charAt(0).toLowerCase() + text.slice(1)}</span>
                </>
              }
              pic={{ fileId: al?.cover }}
              cols={[
                <AlbumName key="al" album={al} />,
                <span key="why" className="mm-1" style={{ color: blue ? 'var(--blue)' : undefined }}>
                  {text}
                </span>,
              ]}
              current={nowId === t.id}
              playing={playing}
              dim={off}
              onPlay={() => (off ? void toast.show({ text: `${t.title} isn’t on this phone` }) : nowId === t.id ? playerStore.toggle() : playMix(m, { startId: t.id }))}
              target={{ kind: 'track', trackId: t.id, dayMix: !!day }}
            />
          )
        })}
      </div>
    </MixHead>
  )
}

/** An address from another day. */
function Gone({ c, set }: { c: Catalogue; set: MixSet }) {
  const phone = useIsPhone()
  const text = 'Mixes are made again every day from what you play. Save one as a playlist to keep it.'
  if (phone)
    return (
      <div className="ppg pin">
        <Blank title="This mix has been refreshed" text={text} />
        <section className="psec">
          <div className="psh">
            <h2>Today’s mixes</h2>
          </div>
          <Carousel>
            {set.items.map((m) => (
              <div key={m.id} style={{ width: 148 }}>
                <MixCard c={c} m={m} />
              </div>
            ))}
          </Carousel>
        </section>
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 24 }}>
      <div style={sx('padding: 72px 0 56px; text-align: center')}>
        <p style={{ margin: 0, fontSize: 34 }}>This mix has been refreshed.</p>
        <p style={sx('margin: 12px auto 0; max-width: 560px; color: var(--q); font-size: 18px')}>{text}</p>
      </div>
      <h2 style={sx('margin: 0 0 18px; font-size: 28px; font-weight: 400')}>Today’s mixes</h2>
      <div className="mgrid">
        {set.items.map((m) => (
          <MixCard key={m.id} c={c} m={m} />
        ))}
      </div>
    </div>
  )
}
