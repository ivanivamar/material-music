/**
 * Library health: six checks on the library, each fixed in its row. The checks and the fixes themselves are in
 * state/health.ts. Nothing here is asked twice: a fix is saved at once and the message has its Undo.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { qualityKind, qualityLabel, useToast } from '../components/ui'
import { removeFromLibraryOp } from '../actions/ops'
import { AuthError } from '../lib/drive'
import { go, href } from '../shell/routes'
import { playList, useNowPlaying } from '../pages/library/playback'
import { useGenres } from '../state/genres'
import {
  ISSUE_KINDS,
  analyse,
  cancelLyrics,
  clearAlbumCover,
  coverCandidates,
  fetchLyrics,
  genreSuggestions,
  healthStore,
  issueCount,
  kbpsOf,
  lowGroups,
  setAlbumCover,
  setAlbumGenres,
  setAlbumYear,
  useHealth,
  useHealthState,
  yearSuggestions,
  type CoverCandidate,
  type DupGroup,
  type IssueKind,
  type LowBitrate,
  type YearSuggestion,
} from '../state/health'
import { checkAgain, useHealthCheck } from '../state/healthCheck'
import { tracksByAlbum, useLibrary, type Album, type Catalogue, type Track } from '../state/library'
import { playerStore } from '../state/player'
import { useIsPhone } from '../state/viewport'
import { fmtBytes } from '../state/views'
import { PillField } from './Field'
import { Chip, Ib, Pb, Sym, Thumb, cx, sx } from './kit'
import { coverPic } from './pics'
import { atText, songsN } from './rows'
import { uploadUi } from './uploadUi'
import { Wavy } from './Wavy'

const n0 = (n: number) => n.toLocaleString('en')
const CHECKS: Record<IssueKind, { name: string; icon: string; text: string; clear: string }> = {
  cover: { name: 'Covers', icon: 'image', text: 'Albums without a cover. The results come from the Cover Art Archive and iTunes.', clear: 'Every album has a cover' },
  lyrics: { name: 'Lyrics', icon: 'lyrics', text: 'Songs without lyrics. They’re looked up on LRCLIB.', clear: 'Nothing left to look up' },
  genre: { name: 'Genres', icon: 'genres', text: 'Albums without a genre. Mixes and smart playlists use it.', clear: 'Every album has a genre' },
  year: { name: 'Years', icon: 'calendar_month', text: 'Albums without a release year.', clear: 'Every album has a year' },
  duplicate: { name: 'Duplicates', icon: 'content_copy', text: 'The same song more than once. Your plays and likes move to the copy you keep.', clear: 'No song is there twice' },
  bitrate: { name: 'Low quality', icon: 'equalizer', text: 'Low bitrate copies. Listen, and replace them if they sound bad.', clear: 'Every copy sounds as it should' },
}
const why = (e: unknown) => (e instanceof AuthError ? 'Sign in again, then try once more' : !navigator.onLine ? 'You’re offline' : ((e as Error)?.message ?? 'Something went wrong'))

/** The messages of this page: what was done, with its Undo. */
function useSay() {
  const toast = useToast()
  return useMemo(
    () => ({
      toast,
      say: (text: string, undo?: () => void) => void toast.show({ text, action: undo && { label: 'Undo', onClick: undo } }),
      bad: (text: string) => void toast.show({ icon: 'alert', tone: 'danger', text, duration: 7000 }),
      hide: (kind: IssueKind, ids: string[], text: string) => {
        healthStore.ignore(kind, ids)
        toast.show({ text, action: { label: 'Undo', onClick: () => healthStore.unignore(kind, ids) } })
      },
    }),
    [toast],
  )
}

/* ── A row ──────────────────────────────────────────── */

const Looking = ({ text = 'Looking…' }: { text?: string }) => (
  <span className="hst" role="status">
    <i />
    {text}
  </span>
)

function Line({ title, sub, cover, noCover, play, onHide, className, acts, children }: { title: string; sub: string; cover?: string | null; noCover?: boolean; play?: ReactNode; onHide?: () => void; className?: string; acts?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cx('sro hro', className)}>
      <div className="srb">
        {noCover ? (
          <span className="hcv hno" aria-hidden="true">
            <Sym name="image" />
          </span>
        ) : (
          cover !== undefined && <Thumb className="hcv" pic={coverPic(cover)} />
        )}
        <span className="stx">
          <span>{title}</span>
          <small>{sub}</small>
        </span>
        {play}
        {onHide && <Ib bare className="hib hhd" label={`Hide ${title}`} icon="visibility_off" size={22} onClick={onHide} />}
        <span className="hac">{acts}</span>
      </div>
      {children}
    </div>
  )
}

function PlayIb({ ids, label }: { ids: string[]; label: string }) {
  const now = useNowPlaying()
  const here = !!now.id && ids.includes(now.id)
  const on = here && now.playing
  return <Ib bare className="hib" label={`${on ? 'Pause' : 'Play'} ${label}`} icon={on ? 'pause-fill' : 'play_arrow-fill'} onClick={() => (here ? playerStore.toggle() : playList(ids, { kind: 'library', id: `health-${ids[0]}`, label: 'Library health' }))} />
}

/** "Other": a value typed by hand. */
function Typed({ label, year, onSave, onClose }: { label: string; year?: boolean; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState('')
  const { say } = useSay()
  const send = (e: FormEvent) => {
    e.preventDefault()
    const t = v.trim()
    if (year ? /^(19|20)\d\d$/.test(t) : t) onSave(t)
    else say(year ? 'Type a year with four digits' : 'Type a genre first')
  }
  return (
    <form className="hfo" onSubmit={send}>
      <PillField
        label={label}
        className="sin hin"
        autoFocus
        value={v}
        onChange={(e) => setV(year ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          onClose()
        }}
        placeholder={label}
        inputMode={year ? 'numeric' : 'text'}
      />
      <Chip type="submit" lead>
        Save
      </Chip>
    </form>
  )
}

/** Long lists draw a screen or two at a time. */
function Grow<T>({ list, row }: { list: T[]; row: (x: T) => ReactNode }) {
  const [max, setMax] = useState(30)
  const end = useRef<HTMLSpanElement>(null)
  const more = list.length > max
  useEffect(() => {
    if (!more || !end.current) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setMax((m) => m + 30), { rootMargin: '900px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [more, max])
  return (
    <>
      {list.slice(0, max).map(row)}
      {more && <span ref={end} aria-hidden="true" style={{ height: 1 }} />}
    </>
  )
}

/* ── Covers ─────────────────────────────────────────── */

/** One result, with the size it really has once the full picture is here. */
function Found({ x, onPick, onBad }: { x: CoverCandidate; onPick: () => void; onBad: () => void }) {
  const [size, setSize] = useState('')
  useEffect(() => {
    let off = false
    const from = (i: number) => {
      if (off || i >= x.full.length) return
      const im = new Image()
      im.onload = () => !off && setSize(`${n0(im.naturalWidth)} × ${n0(im.naturalHeight)}`)
      im.onerror = () => from(i + 1)
      im.src = x.full[i]
    }
    from(0)
    return () => {
      off = true
    }
  }, [x])
  return (
    <button type="button" className="card" onClick={onPick} aria-label={`Use the cover from ${x.source}${size ? `, ${size} pixels` : ''}`}>
      <span className="cov">
        <span className="art">
          <img src={x.thumb} alt="" onError={onBad} />
        </span>
      </span>
      <span className="hct">
        {size || '…'}
        <small>{x.source}</small>
      </span>
    </button>
  )
}

function CoverRow({ a, songs }: { a: Album; songs: number }) {
  const { say, bad, hide } = useSay()
  const [wait, setWait] = useState('')
  const [found, setFound] = useState<CoverCandidate[] | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const none = () => say(`No cover found for ${a.title}. Choose a file instead`)
  const find = async () => {
    setWait('Looking…')
    try {
      const l = await coverCandidates(a)
      if (l.length) setFound(l)
      else none()
    } catch {
      bad('Couldn’t look for covers. Check your connection')
    }
    setWait('')
  }
  const save = async (src: Blob | string[]) => {
    setWait('Saving…')
    try {
      await setAlbumCover(a.id, src)
      say(`Cover added to ${a.title}`, () => void clearAlbumCover(a.id).catch((e) => bad(why(e))))
    } catch (e) {
      bad(why(e))
      setWait('')
    }
  }
  const drop = (id: string) => {
    const l = (found ?? []).filter((x) => x.id !== id)
    setFound(l.length ? l : null)
    if (!l.length) none()
  }
  return (
    <Line
      title={a.title}
      sub={`${a.artist}, ${songsN(songs)}`}
      noCover
      onHide={() => hide('cover', [a.id], `${a.title} hidden`)}
      acts={
        wait ? (
          <Looking text={wait} />
        ) : (
          <>
            <Chip onClick={() => file.current?.click()}>Choose file</Chip>
            {!found && <Chip onClick={() => void find()}>Find cover</Chip>}
          </>
        )
      }
    >
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void save(f)
        }}
      />
      {found && wait !== 'Saving…' && (
        <div className="hca">
          {found.map((x) => (
            <Found key={x.id} x={x} onPick={() => void save(x.full)} onBad={() => drop(x.id)} />
          ))}
        </div>
      )}
    </Line>
  )
}

/* ── Genres and years ───────────────────────────────── */

function GenreRow({ a, c }: { a: Album; c: Catalogue }) {
  const { say, hide } = useSay()
  const { doc } = useGenres()
  const [other, setOther] = useState(false)
  const picks = useMemo(() => {
    const s = genreSuggestions(c, doc, a)
    return [...s.fromArtist, ...s.common].slice(0, 3)
  }, [c, doc, a])
  const put = (g: string) => {
    setAlbumGenres(a.id, [g])
    say(`${a.title} is now ${g}`, () => setAlbumGenres(a.id, []))
  }
  return (
    <Line
      title={a.title}
      sub={a.artist}
      cover={a.cover ?? null}
      onHide={() => hide('genre', [a.id], `${a.title} hidden`)}
      acts={
        <>
          {picks.map((g) => (
            <Chip key={g} onClick={() => put(g)}>
              {g}
            </Chip>
          ))}
          <Chip aria-expanded={other} onClick={() => setOther(!other)}>
            Other
          </Chip>
        </>
      }
    >
      {other && <Typed label="Type a genre" onSave={put} onClose={() => setOther(false)} />}
    </Line>
  )
}

/** Years are looked up as their rows come into the list, one after another (MusicBrainz takes one question a second). */
const years = new Map<string, YearSuggestion[]>()
let yearLine: Promise<unknown> = Promise.resolve()

function useYears(a: Album): YearSuggestion[] | null {
  const [got, setGot] = useState(years.get(a.id) ?? null)
  useEffect(() => {
    if (years.has(a.id)) return
    let gone = false
    yearLine = yearLine.then(async () => {
      if (gone) return
      try {
        years.set(a.id, await yearSuggestions(a))
      } catch {
        /* no answer: it can still be typed, and is asked again the next time the row shows */
      }
      if (!gone) setGot(years.get(a.id) ?? [])
    })
    return () => {
      gone = true
    }
  }, [a])
  return got
}

function YearRow({ a }: { a: Album }) {
  const { say, bad, hide } = useSay()
  const [other, setOther] = useState(false)
  const [saving, setSaving] = useState(false)
  const found = useYears(a)
  const put = async (y: number) => {
    setSaving(true)
    try {
      await setAlbumYear(a.id, y)
      say(`${a.title}, ${y}`, () => void setAlbumYear(a.id, null).catch((e) => bad(why(e))))
    } catch (e) {
      bad(why(e))
      setSaving(false)
    }
  }
  return (
    <Line
      title={a.title}
      sub={a.artist}
      cover={a.cover ?? null}
      onHide={() => hide('year', [a.id], `${a.title} hidden`)}
      acts={
        saving ? (
          <Looking text="Saving…" />
        ) : (
          <>
            {!found && <Looking />}
            {found?.slice(0, 3).map((s) => (
              <Chip key={s.year} onClick={() => void put(s.year)}>
                {s.year}
                <small>{s.source}</small>
              </Chip>
            ))}
            <Chip aria-expanded={other} onClick={() => setOther(!other)}>
              Other
            </Chip>
          </>
        )
      }
    >
      {other && !saving && <Typed year label="Type a year" onSave={(v) => void put(Number(v))} onClose={() => setOther(false)} />}
    </Line>
  )
}

/* ── Lyrics ─────────────────────────────────────────── */

function LyricsRow({ t, c, again }: { t: Track; c: Catalogue; again?: boolean }) {
  const { hide } = useSay()
  const { lyricState, job } = useHealthState()
  const a = c.albums[t.albumId]
  return (
    <Line
      title={t.title}
      sub={[t.artist, a?.title].filter(Boolean).join(', ')}
      cover={a?.cover ?? null}
      onHide={() => hide('lyrics', [t.id], `${t.title} hidden`)}
      acts={lyricState[t.id] === 'looking' ? <Looking /> : !job.running && <Chip onClick={() => void fetchLyrics([t.id], { force: true })}>{again ? 'Try again' : 'Look up'}</Chip>}
    />
  )
}

function LyricsJob() {
  const { job } = useHealthState()
  return (
    <div className="hjo">
      <div>
        <span role="status">
          {n0(job.done)} of {n0(job.total)}, {n0(job.found)} found{job.missed > 0 && `, ${n0(job.missed)} not on LRCLIB`}
        </span>
        <Chip onClick={cancelLyrics}>Stop</Chip>
      </div>
      <Wavy pct={job.total ? (job.done / job.total) * 100 : 0} run plain />
    </div>
  )
}

function NotFound({ list, c, busy }: { list: Track[]; c: Catalogue; busy: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="sgr hnf">
      <div className={cx('sro', open && 'open')}>
        <div className="srb">
          <button type="button" className="hnt" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span className="stx">
              <span>Not on LRCLIB</span>
              <small>{list.length === 1 ? '1 song. It doesn’t count as something to fix' : `${n0(list.length)} songs. They don’t count as something to fix`}</small>
            </span>
            <span className="srx">
              <Sym name="expand_more" />
            </span>
          </button>
          {!busy && list.length > 1 && <Chip onClick={() => void fetchLyrics(list.map((t) => t.id), { force: true })}>Try all again</Chip>}
        </div>
      </div>
      {open && <Grow list={list} row={(t) => <LyricsRow key={t.id} t={t} c={c} again />} />}
    </div>
  )
}

/* ── Duplicates and low quality ─────────────────────── */

const QUALITY = { flac24: 'Hi-Res', flac16: 'Lossless', opus: 'Opus' }
const quality = (t: Track) => {
  const q = { bitDepth: t.flac?.bitDepth, sampleRate: t.flac?.sampleRate }
  return [QUALITY[qualityKind('flac', q.bitDepth, q.sampleRate)], qualityLabel('flac', q), t.flac?.size ? fmtBytes(t.flac.size) : ''].filter(Boolean).join(', ')
}

function DupRow({ g, c }: { g: DupGroup; c: Catalogue }) {
  const { toast, hide } = useSay()
  const [busy, setBusy] = useState(false)
  const copies = g.trackIds.map((id) => c.tracks[id]).filter(Boolean)
  if (copies.length < 2) return null
  const [t] = copies
  const many = copies.length > 2
  const from = (x: Track) => c.albums[x.albumId]?.title ?? 'no album'
  const keep = async (x: Track) => {
    setBusy(true)
    await removeFromLibraryOp(toast, { kind: 'track', trackIds: copies.filter((y) => y.id !== x.id).map((y) => y.id) }, { id: x.id, from: from(x) })
    setBusy(false)
  }
  return (
    <Line className="dup" title={t.title} sub={`${t.artist}, ${copies.length} copies`} acts={busy ? <Looking text="Saving…" /> : <Chip onClick={() => hide('duplicate', [g.id], many ? 'All the copies stay' : 'Both copies stay')}>{many ? 'Keep all' : 'Keep both'}</Chip>}>
      <div className="hcp">
        {copies.map((x, i) => (
          <div key={x.id}>
            <Thumb className="hcv" pic={coverPic(c.albums[x.albumId]?.cover)} />
            <span className="stx">
              <span>
                {from(x)}
                {i === 0 && (
                  <b className="hbe">
                    <Sym name="check_circle-fill" size={18} />
                    Best copy
                  </b>
                )}
              </span>
              <small>{quality(x)}</small>
            </span>
            <PlayIb ids={[x.id]} label={`${x.title}, ${from(x)}`} />
            <Chip lead={i === 0} disabled={busy} onClick={() => void keep(x)} aria-label={`Keep the copy from ${from(x)}`}>
              Keep this one
            </Chip>
          </div>
        ))}
      </div>
    </Line>
  )
}

/** An album with some low quality songs reads as the album; one song out of several reads as the song. */
const lowName = (g: LowBitrate[], c: Catalogue) => {
  const [{ track: t }] = g
  const a = c.albums[t.albumId]
  return g.length === 1 && a && (tracksByAlbum(c).get(a.id)?.length ?? 0) > 1 ? t.title : (a?.title ?? t.title)
}
function LowRow({ g, c, phone }: { g: LowBitrate[]; c: Catalogue; phone: boolean }) {
  const { say, hide } = useSay()
  const [{ track: t }] = g
  const name = lowName(g, c)
  const kbps = g.map((b) => kbpsOf(b.track)).filter((k): k is number => k !== null)
  const at = kbps.length ? `${n0(Math.round(kbps.reduce((x, k) => x + k, 0) / kbps.length))} kbps` : g[0].why
  const ids = g.map((b) => b.track.id)
  return (
    <Line
      title={name}
      sub={`${t.artist}, ${songsN(g.length)} at ${at}`}
      cover={c.albums[t.albumId]?.cover ?? null}
      play={<PlayIb ids={ids} label={name} />}
      acts={
        <>
          <Chip onClick={() => hide('bitrate', ids, `${name} stays as it is`)}>Sounds fine</Chip>
          {!phone && (
            <Chip
              onClick={() => {
                uploadUi.show()
                say('Drop the better copy. Your plays and likes stay')
              }}
            >
              Replace
            </Chip>
          )}
        </>
      }
    />
  )
}

/* ── What you hid ───────────────────────────────────── */

interface Hidden {
  ids: string[]
  title: string
  sub: string
  cover: string | null
}
function useHidden(kind: IssueKind, c: Catalogue | null): Hidden[] {
  const { doc } = useGenres()
  const { ignored } = useHealthState()
  const mine = ignored[kind]
  return useMemo(() => {
    if (!c || !mine?.length) return []
    const has = new Set(mine)
    const all = analyse(c, doc, {})
    const albums = (l: Album[]) => l.filter((a) => has.has(a.id)).map((a) => ({ ids: [a.id], title: a.title, sub: a.artist, cover: a.cover ?? null }))
    const song = (t: Track, ids: string[], title = t.title) => ({ ids, title, sub: t.artist, cover: c.albums[t.albumId]?.cover ?? null })
    if (kind === 'cover') return albums(all.covers)
    if (kind === 'genre') return albums(all.genres)
    if (kind === 'year') return albums(all.years)
    if (kind === 'lyrics') return all.lyrics.filter((t) => has.has(t.id)).map((t) => song(t, [t.id]))
    if (kind === 'duplicate') return all.duplicates.filter((g) => has.has(g.id)).map((g) => song(c.tracks[g.trackIds[0]], [g.id]))
    return lowGroups(all.bitrate.filter((b) => has.has(b.track.id))).map((g) => song(g[0].track, g.map((b) => b.track.id), lowName(g, c)))
  }, [kind, c, doc, mine])
}

function HiddenList({ kind, list }: { kind: IssueKind; list: Hidden[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="hhi">
      <button type="button" className="plk hhb" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide' : 'Show'} the {list.length === 1 ? 'one' : n0(list.length)} you hid
      </button>
      <div className="sgr">
        {open && (
          <Grow
            list={list}
            row={(h) => <Line key={h.ids[0]} className="dim" title={h.title} sub={h.sub} cover={h.cover} noCover={kind === 'cover'} acts={<Chip onClick={() => healthStore.unignore(kind, h.ids)}>Show again</Chip>} />}
          />
        )}
      </div>
    </div>
  )
}

/* ── The page ───────────────────────────────────────── */

export function Health() {
  const h = useHealth()
  const { data: c } = useLibrary()
  const { job, lyricState } = useHealthState()
  const { checking, checkedAt } = useHealthCheck()
  const phone = useIsPhone()
  const { say, bad } = useSay()
  const [tab, setTab] = useState<IssueKind | null>(null)

  // a song leaves the list as soon as its lyrics are found; they are saved a few seconds later
  const lyrics = useMemo(() => h?.lyrics.filter((t) => lyricState[t.id] !== 'found') ?? [], [h, lyricState])
  const count = h && { ...issueCount(h), lyrics: lyrics.length }
  const total = count ? ISSUE_KINDS.reduce((n, k) => n + count[k], 0) : 0
  const first = count && (ISSUE_KINDS.find((k) => count[k] > 0) ?? 'cover')
  // the first check with something to fix is the one that opens, and it stays when that runs out
  if (!tab && first) setTab(first)
  const kind = tab ?? 'cover'
  const K = CHECKS[kind]
  const hidden = useHidden(kind, c)
  const songs = c ? Object.keys(c.tracks).length : 0

  const live = useRef(total)
  useEffect(() => {
    live.current = total
  })
  const check = async () => {
    const was = total
    if (!(await checkAgain())) return checking ? undefined : bad('Couldn’t check. Look at your connection')
    // the new scan is on screen by the next frame
    window.setTimeout(() => {
      const more = live.current - was
      say(more > 0 ? `${n0(more)} new ${more === 1 ? 'thing' : 'things'} to fix` : live.current ? 'Nothing new to fix' : 'Everything is in order')
    }, 60)
  }

  // "just now" turns into the time once it is no longer true
  const [, tick] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => tick((x) => x + 1), 60_000)
    return () => window.clearInterval(t)
  }, [])
  const when = Date.now() - checkedAt < 60_000 ? 'just now' : atText(checkedAt)
  const sum = !count ? 'Checking your library…' : checking ? `Checking ${songsN(songs)}…` : `${total ? `${n0(total)} ${total === 1 ? 'thing' : 'things'}` : 'Nothing'} to fix, checked ${when}`

  const n = count?.[kind] ?? 0
  const running = kind === 'lyrics' && job.running && !job.stopping
  const clear = !!count && !n && !running
  const next = count && ISSUE_KINDS.find((k) => k !== kind && count[k] > 0)
  const missed = kind === 'lyrics' && h ? h.lyricsNotFound.filter((t) => lyricState[t.id] !== 'found') : []

  const rows = (): ReactNode => {
    if (!h || !c) return null
    if (kind === 'cover') return <Grow key={kind} list={h.covers} row={(a) => <CoverRow key={a.id} a={a} songs={tracksByAlbum(c).get(a.id)?.length ?? 0} />} />
    if (kind === 'lyrics') return <Grow key={kind} list={lyrics} row={(t) => <LyricsRow key={t.id} t={t} c={c} />} />
    if (kind === 'genre') return <Grow key={kind} list={h.genres} row={(a) => <GenreRow key={a.id} a={a} c={c} />} />
    if (kind === 'year') return <Grow key={kind} list={h.years} row={(a) => <YearRow key={a.id} a={a} />} />
    if (kind === 'duplicate') return <Grow key={kind} list={h.duplicates} row={(g) => <DupRow key={g.id} g={g} c={c} />} />
    return <Grow key={kind} list={lowGroups(h.bitrate)} row={(g) => <LowRow key={g[0].track.albumId} g={g} c={c} phone={phone} />} />
  }
  const body = count && c && (
    <>
      {!clear && (
        <>
          <div className="hhe">
            <div>
              <h2>{K.name}</h2>
              <p>{phone && kind === 'bitrate' ? 'Low bitrate copies. Listen, and replace them from your computer if they sound bad.' : K.text}</p>
            </div>
            {kind === 'lyrics' && n > 1 && !job.running && (
              <Chip lead onClick={() => void fetchLyrics(lyrics.map((t) => t.id))}>
                Look up all
              </Chip>
            )}
          </div>
          {running && <LyricsJob />}
          {n > 0 && <div className="sgr">{rows()}</div>}
        </>
      )}
      {clear && total > 0 && (
        <div className="hcl">
          <span className="hck">
            <Sym name="check" size={44} />
          </span>
          <h2>{K.clear}</h2>
          {next && (
            <Chip lead onClick={() => setTab(next)}>
              Go to {CHECKS[next].name.toLowerCase()}
            </Chip>
          )}
        </div>
      )}
      {clear && !total && (
        <div className="hcl all">
          <span className="hck">
            <Sym name="check" size={64} />
          </span>
          <h2>Your library is in perfect shape</h2>
          <p>{songsN(songs)}, and nothing left to fix.</p>
          <Chip onClick={() => go(href('library'))}>Go to Library</Chip>
        </div>
      )}
      {missed.length > 0 && <NotFound list={missed} c={c} busy={job.running} />}
      {hidden.length > 0 && <HiddenList key={kind} kind={kind} list={hidden} />}
    </>
  )
  const mark = (k: IssueKind, size: number) =>
    count &&
    (count[k] ? (
      <span className={phone ? 'tn' : 'hnn'}>{n0(count[k])}</span>
    ) : (
      <span className="hok">
        <Sym name="check" size={size} />
      </span>
    ))
  const say_ = (k: IssueKind) => (count ? `${CHECKS[k].name}, ${count[k] ? `${n0(count[k])} to fix` : 'clear'}` : CHECKS[k].name)

  if (phone)
    return (
      <div className="ppg">
        <header className="phd">
          <div style={sx('flex: 1; min-width: 0')}>
            <h1>Library health</h1>
            <p role="status">{sum}</p>
          </div>
          <Pb label="Check again" icon="sync" onClick={() => void check()} aria-busy={checking} />
        </header>
        <div className="ltabs plt hta" role="tablist" aria-label="Checks">
          {ISSUE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={k === kind ? 'on' : ''}
              role="tab"
              aria-selected={k === kind}
              aria-label={say_(k)}
              onClick={(e) => {
                setTab(k)
                e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
              }}
            >
              <span className="tl">{CHECKS[k].name}</span>
              {mark(k, 18)}
            </button>
          ))}
        </div>
        <div className="hco">{body}</div>
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 28 }}>
      <h1 style={sx('margin: 0; font-size: 48px; line-height: 1.15; font-weight: 400; letter-spacing: -.02em')}>Library health</h1>
      <p role="status" style={sx('margin: 10px 0 0; color: var(--q); font-size: 18px')}>
        {sum}
      </p>
      <div className="sla">
        <nav className="snv" aria-label="Checks">
          {ISSUE_KINDS.map((k) => (
            <button key={k} type="button" className={cx('nv', k === kind && 'on')} aria-current={k === kind || undefined} aria-label={say_(k)} onClick={() => setTab(k)}>
              <Sym name={CHECKS[k].icon} size={22} />
              <span style={{ flex: 1 }}>{CHECKS[k].name}</span>
              {mark(k, 20)}
            </button>
          ))}
          <div className="hcb">
            <Chip onClick={() => void check()} aria-busy={checking}>
              <Sym name="sync" size={22} />
              Check again
            </Chip>
          </div>
        </nav>
        <div className="sco hco">{body}</div>
      </div>
    </div>
  )
}
