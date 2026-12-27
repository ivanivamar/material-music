/** Details of a song or an album, and About an artist: one popup (a sheet on the phone) with the facts in groups. */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Skeleton, formatTime, qualityLabel } from '../components/ui'
import { actions, type DetailsTarget } from '../actions/actions'
import { songArtists, type SongArtist } from '../lib/songArtists'
import { artistTrackIds } from '../pages/library/playback'
import { openExternal } from '../pages/releases/parts'
import { albumHref, artistHref, go } from '../shell/routes'
import { artistBio } from '../state/artistBio'
import { useLoad } from '../state/artistExtras'
import { albumGenresOf, artistGenresOf, useGenres } from '../state/genres'
import { useHistory, type Play } from '../state/history'
import { useLibrary, type Artist, type Track } from '../state/library'
import { useIsLiked } from '../state/likes'
import { useReleases } from '../state/releases'
import { RELEASE_LABEL, albumInfos, artistInfos, fmtBytes } from '../state/views'
import { FORM_AT } from './Form'
import { Chip, Ib, Picture, Sym, cx, type Pic } from './kit'
import { artPic, coverPic } from './pics'
import { Popup } from './Popup'
import { agoText, lengthText, qualityWord, releasedText } from './rows'

type Fact = [string, ReactNode] | false | '' | null | undefined
type Facts = [string, Fact[]]

const close = () => actions.closeDialog()
const open = (to: string) => {
  close()
  go(to)
}
const n0 = (n: number) => n.toLocaleString('en-US')
const times = (n: number) => (n ? `${n0(n)} ${n === 1 ? 'time' : 'times'}` : 'Never')
const quality = (bitDepth?: number, sampleRate?: number) => `${qualityWord(bitDepth, sampleRate)}, ${qualityLabel('flac', { bitDepth, sampleRate })}`

/** How often these songs were played, when last, and which one the most. */
function usePlays(ids: string[]) {
  const all = useHistory().plays
  return useMemo(() => {
    const mine = new Set(ids)
    const by = new Map<string, number>()
    let last: Play | undefined
    let count = 0
    for (const p of all) {
      if (!mine.has(p.trackId)) continue
      count++
      last = p
      by.set(p.trackId, (by.get(p.trackId) ?? 0) + 1)
    }
    const top = [...by].sort((a, b) => b[1] - a[1])[0]?.[0]
    return { count, last: last && agoText(last.at * 1000), top }
  }, [all, ids])
}

function Shell({ label, pic, title, by, line, facts, edit, children }: { label: string; pic: Pic; title: string; by?: SongArtist[]; line: ReactNode; facts: Facts[]; edit?: { label: string; run: () => void }; children?: ReactNode }) {
  // back or forward to another page: it doesn't stay over that one
  useEffect(() => {
    window.addEventListener('hashchange', close)
    return () => window.removeEventListener('hashchange', close)
  }, [])
  return (
    <Popup label={label} scrim className="dsheet dtl" onClose={close} style={{ ...FORM_AT, top: 104, width: 720, maxHeight: 'min(800px, calc(100% - 232px))' }}>
      <span className="dtx">
        <Ib label="Close" icon="close" onClick={close} />
      </span>
      <div className="dtb">
        <header className="dth">
          <span className="dti">
            <Picture pic={pic} r={pic.round ? '50%' : 'inherit'} />
          </span>
          <div>
            <h2>{title}</h2>
            {by && (
              <p>
                {by.map((a, i) => (
                  <span key={a.name + i}>
                    {a.id ? (
                      <button type="button" className="arl" onClick={() => open(artistHref(a.id!))}>
                        {a.name}
                      </button>
                    ) : (
                      a.name
                    )}
                    {i < by.length - 1 && ', '}
                  </span>
                ))}
              </p>
            )}
            <p className="dts">{line}</p>
          </div>
        </header>
        {children}
        <div className={cx('dtc', facts.length === 2 && 'two')}>
          {facts.map(([h, list]) => (
            <section key={h}>
              <h3>{h}</h3>
              <dl>
                {list.map(
                  (f) =>
                    f && (
                      <div key={f[0]}>
                        <dt>{f[0]}</dt>
                        <dd>{f[1]}</dd>
                      </div>
                    ),
                )}
              </dl>
            </section>
          ))}
        </div>
      </div>
      {edit && (
        <footer className="dtf">
          <Chip onClick={edit.run}>
            <Sym name="edit" size={22} />
            {edit.label}
          </Chip>
        </footer>
      )}
    </Popup>
  )
}

function Song({ t }: { t: Track }) {
  const c = useLibrary().data!
  const { doc } = useGenres()
  const liked = useIsLiked(t.id)
  const ids = useMemo(() => [t.id], [t.id])
  const plays = usePlays(ids)
  const a = c.albums[t.albumId]
  const info = a && albumInfos(c).get(a.id)
  const disc = info && info.discs > 1 ? `, disc ${t.disc}` : ''
  const of = info?.tracks.filter((x) => x.disc === t.disc).length ?? 0
  return (
    <Shell
      label={`Details of ${t.title}`}
      pic={coverPic(a?.cover)}
      title={t.title}
      by={songArtists(t, c)}
      line={
        a && (
          <button type="button" className="arl" onClick={() => open(albumHref(a.id))}>
            {a.title}
          </button>
        )
      }
      facts={[
        ['Song', [t.track !== null && ['Track', `${of >= t.track ? `${t.track} of ${of}` : t.track}${disc}`], !!t.duration && ['Length', formatTime(t.duration)], ['Genre', albumGenresOf(doc, a).genres[0] ?? 'None'], a && ['Released', releasedText(a)]]],
        ['File', [['Quality', quality(t.flac?.bitDepth, t.flac?.sampleRate)], !!t.flac?.size && ['Size', fmtBytes(t.flac.size)], ['Phone copy', t.mobile?.id ? `Opus 160, ${fmtBytes(t.mobile.size)}` : 'None'], ['Lyrics', !t.lyrics?.trim() ? 'None' : t.syncedLyrics ? 'In time with the music' : 'Text only']]],
        ['You', [['Played', times(plays.count)], plays.last && ['Last played', plays.last], ['Liked', liked ? 'Yes' : 'No'], !!agoText(t.addedAt) && ['Added', agoText(t.addedAt)]]],
      ]}
      edit={{ label: 'Edit song info', run: () => actions.editInfo({ kind: 'track', trackId: t.id }) }}
    />
  )
}

function Album({ id }: { id: string }) {
  const c = useLibrary().data!
  const { doc } = useGenres()
  const info = albumInfos(c).get(id)!
  const { album: a, tracks } = info
  const ids = useMemo(() => tracks.map((t) => t.id), [tracks])
  const plays = usePlays(ids)
  const small = tracks.filter((t) => t.mobile?.id)
  const words = tracks.filter((t) => t.lyrics?.trim()).length
  const n = tracks.length
  return (
    <Shell
      label={`Details of ${a.title}`}
      pic={coverPic(a.cover)}
      title={a.title}
      by={a.artists?.length ? a.artists : [{ name: a.artist, id: a.artistId }]}
      line={[RELEASE_LABEL[info.kind].one, a.year].filter(Boolean).join(', ')}
      facts={[
        ['Album', [['Songs', n0(n)], ['Length', n === 1 ? formatTime(info.seconds) : lengthText(info.seconds)], ['Genre', albumGenresOf(doc, a).genres[0] ?? 'None'], ['Released', releasedText(a)]]],
        ['Files', [!!n && ['Quality', quality(info.bitDepth, info.sampleRate)], ['Size', fmtBytes(info.bytes)], ['Phone copies', small.length ? `Opus 160, ${fmtBytes(small.reduce((b, t) => b + (t.mobile?.size ?? 0), 0))}` : 'None'], ['Lyrics', !words ? 'None' : words === n ? (n === 1 ? 'Yes' : 'Every song') : `${words} of ${n} songs`]]],
        ['You', [['Played', times(plays.count)], plays.last && ['Last played', plays.last], n > 1 && !!plays.top && ['Most played', c.tracks[plays.top]?.title], !!agoText(a.addedAt) && ['Added', agoText(a.addedAt)]]],
      ]}
      edit={{ label: 'Edit album info', run: () => actions.editInfo({ kind: 'album', albumId: a.id }) }}
    />
  )
}

/** Wikipedia's words: the first paragraph, the rest behind Read more. */
function Bio({ artist }: { artist: Artist }) {
  const mbid = useReleases().doc.resolved[artist.id]?.mbid
  const [all, setAll] = useState(false)
  const res = useLoad(`bio:${artist.id}:${mbid ?? ''}`, () => artistBio(artist, mbid))
  if (res.state === 'loading')
    return (
      <div className="dtp" aria-busy="true" aria-label="Loading the description">
        {['100%', '96%', '60%'].map((w) => (
          <p key={w}>
            <Skeleton width={w} height={16} radius={8} />
          </p>
        ))}
      </div>
    )
  const bio = res.state === 'ok' ? res.value.bio : null
  if (!bio) return <p className="dtp dtn">{res.state === 'ok' ? 'No description found.' : navigator.onLine ? 'The description couldn’t be loaded. Try again in a moment.' : 'The description loads when you’re back online.'}</p>
  return (
    <div className="dtp">
      {(all ? bio.text : bio.text.slice(0, 1)).map((p, i) => (
        <p key={i} lang={bio.lang}>
          {p}
        </p>
      ))}
      <div>
        {bio.text.length > 1 && (
          <button type="button" className="plk" onClick={() => setAll(!all)}>
            {all ? 'Read less' : 'Read more'}
          </button>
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

function About({ id }: { id: string }) {
  const c = useLibrary().data!
  const { doc } = useGenres()
  const info = artistInfos(c).get(id)!
  const ids = useMemo(() => artistTrackIds(c, id), [c, id])
  const plays = usePlays(ids)
  const bytes = info.albums.reduce((n, a) => n + (albumInfos(c).get(a.id)?.bytes ?? 0), 0)
  const last = ids.reduce((x, t) => (c.tracks[t]?.addedAt > x ? c.tracks[t].addedAt : x), '')
  return (
    <Shell
      label={`About ${info.artist.name}`}
      pic={artPic(c, info.artist)}
      title={info.artist.name}
      line={artistGenresOf(doc, c, id).genres.slice(0, 3).join(', ')}
      facts={[
        ['In your library', [['Albums', n0(info.albums.length)], ['Songs', n0(info.tracks)], ['Length', lengthText(info.seconds)], ['Size', fmtBytes(bytes)]]],
        ['You', [['Played', times(plays.count)], plays.last && ['Last played', plays.last], !!plays.top && ['Most played', c.tracks[plays.top]?.title], !!agoText(last) && ['Last added', agoText(last)]]],
      ]}
    >
      <Bio key={id} artist={info.artist} />
    </Shell>
  )
}

export function Details({ target }: { target: DetailsTarget }) {
  const { data: c } = useLibrary()
  if (!c) return null
  if (target.kind === 'track') return c.tracks[target.trackId] ? <Song t={c.tracks[target.trackId]} /> : null
  if (target.kind === 'album') return albumInfos(c).has(target.albumId) ? <Album id={target.albumId} /> : null
  return artistInfos(c).has(target.artistId) ? <About id={target.artistId} /> : null
}
