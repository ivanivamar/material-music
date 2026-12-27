/**
 * Library health (DS HealthPage): six checks on your own library, each fixed right in its row or ignored on
 * this device. The checks and the fixes are the app's own (state/health.ts); this page only lays them out:
 *
 *   Covers      Find cover (Cover Art Archive + iTunes, pick one) · Choose a file · Ignore
 *   Lyrics      Look up (LRCLIB) per song, Look up all with a progress card · Instrumental, ignore
 *   Genres      Set genre: chips from the artist's other albums / the most used in the library, or type one
 *   Years       Look up (MusicBrainz, iTunes) → pick a year, or type one
 *   Duplicates  Keep this one → the other copies are removed (Undo in the toast) · Keep all
 *   Low quality Replace (Upload page) · Sounds fine, ignore
 *
 * The counts follow the library live (a fix leaves the list as it saves); Check again pulls library.json from
 * Drive and re-runs the scan. Find all covers / Look up all years run in pages/health/bulk.ts.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Art, Button, Chip, IconButton, QualityBadge, Skeleton, StickyTitle, formatTime, qualityKind, qualityLabel, useToast } from '../../components/ui'
import { Icon, type IconName } from '../../design/icons'
import { AuthError } from '../../lib/drive'
import { removeFromLibraryOp } from '../../actions/ops'
import { albumHref } from '../../shell/routes'
import {
  cancelLyrics,
  coverCandidates,
  fetchLyrics,
  genreSuggestions,
  hasLyrics,
  healthStore,
  ISSUE_KINDS,
  issueCount,
  kbpsOf,
  LOW_KBPS,
  setAlbumCover,
  setAlbumGenres,
  setAlbumYear,
  useHealth,
  useHealthState,
  yearSuggestions,
  type CoverCandidate,
  type DupGroup,
  type Health as HealthData,
  type IssueKind,
  type YearSuggestion,
} from '../../state/health'
import { useGenres } from '../../state/genres'
import { uploadUi } from '../../mm/uploadUi'
import { useLibrary, type Album, type Catalogue, type Track } from '../../state/library'
import { playerStore } from '../../state/player'
import { useIsPhone } from '../../state/viewport'
import { playList, useNowPlaying } from '../library/playback'
import { checkAgain, clearBulk, runBulk, stopBulk, useBulk } from './bulk'
import { fmtBytes, fmtN, plural } from '../../state/views'

interface KindDef {
  label: string
  icon: IconName
  title: string
  /** "of 412 albums" */
  of: 'albums' | 'songs' | 'dups'
  hint: string
  clear: [string, string]
}

const KINDS: Record<IssueKind, KindDef> = {
  cover: {
    label: 'Covers',
    icon: 'image',
    title: 'Missing artwork',
    of: 'albums',
    hint: 'Albums without a cover. Pick one of the matches found online, or choose an image file.',
    clear: ['Every album has a cover', 'Nothing in your library is missing artwork.'],
  },
  lyrics: {
    label: 'Lyrics',
    icon: 'lyrics',
    title: 'Missing lyrics',
    of: 'songs',
    hint: 'Songs with no lyrics in the file. Material Music looks them up on LRCLIB, synced to the music where it can.',
    clear: ['Every song has lyrics', 'Or is marked as instrumental.'],
  },
  genre: {
    label: 'Genres',
    icon: 'sell',
    title: 'Missing genres',
    of: 'albums',
    hint: 'Albums without a genre, so they never show up in genre mixes, smart playlists or the DJ’s genre picks.',
    clear: ['Every album has a genre', 'Genre mixes and smart playlists see all of your music.'],
  },
  year: {
    label: 'Years',
    icon: 'calendar_today',
    title: 'Missing release year',
    of: 'albums',
    hint: 'Albums without a year, so they’re left out of decade mixes and sorting by year. Look it up on MusicBrainz or type it.',
    clear: ['Every album has a year', 'Decade mixes and sorting by year include everything.'],
  },
  duplicate: {
    label: 'Duplicates',
    icon: 'content_copy',
    title: 'Duplicate songs',
    of: 'dups',
    hint: 'The same song more than once: same ISRC, or same title, artist and length. The best copy is marked; keep one or keep them all.',
    clear: ['No duplicates', 'No song is in your library twice.'],
  },
  bitrate: {
    label: 'Low quality',
    icon: 'graphic_eq',
    title: 'Low audio quality',
    of: 'songs',
    hint: `FLAC files under ${LOW_KBPS} kbit/s or under 44.1 kHz, often converted from an MP3. Upload a better copy, or ignore it if it’s just quiet music.`,
    clear: ['Everything sounds as it should', `No FLAC under ${LOW_KBPS} kbit/s or 44.1 kHz.`],
  },
}

const PAGE = 100
const errText = (e: unknown) => (e instanceof AuthError ? 'Sign in again, then retry.' : ((e as Error)?.message ?? 'Something went wrong.'))

export function Health() {
  const h = useHealth()
  const { data } = useLibrary()
  const st = useHealthState()
  const phone = useIsPhone()
  const [tab, setTab] = useState<IssueKind | null>(null)

  const counts = h ? issueCount(h) : null
  const total = counts ? ISSUE_KINDS.reduce((n, k) => n + counts[k], 0) : 0
  const areas = counts ? ISSUE_KINDS.filter((k) => counts[k] > 0).length : 0
  const first = counts ? (ISSUE_KINDS.find((k) => counts[k] > 0) ?? 'cover') : 'cover'
  const kind = tab ?? first
  const bulk = useBulk()
  const checked = `checked at ${new Date(bulk.checkedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  const ignoredN = Object.values(st.ignored).reduce((n, l) => n + (l?.length ?? 0), 0)
  const albumsN = data ? Object.keys(data.albums).length : 0
  const songsN = data ? Object.keys(data.tracks).length : 0
  const ofText = (k: IssueKind) => (KINDS[k].of === 'albums' ? `of ${fmtN(albumsN)} albums` : KINDS[k].of === 'songs' ? `of ${fmtN(songsN)} songs` : 'songs in two or more copies')

  return (
    <div className={`sn-lh ${phone ? 'is-phone' : ''}`}>
      <StickyTitle title="Library health" sub={h ? (total ? `${fmtN(total)} to fix` : 'All clear') : undefined}>
        {!phone && (
          <Button variant="outlined" size="sm" icon="refresh" disabled={bulk.checking} onClick={() => void checkAgain()}>
            Check again
          </Button>
        )}
      </StickyTitle>
      <header className="sn-lh-head">
        <div className="sn-lh-head-text">
          <span className="sn-lh-k">Settings · Library</span>
          <h1>Library health</h1>
          <p>
            {!h ? (
              'Checking your library…'
            ) : total ? (
              <span>
                <b>{plural(total, 'thing', 'things')} to fix</b> in {plural(areas, 'area', 'areas')} · {checked}
              </span>
            ) : (
              <>
                <Icon name="check_circle" className="ok" />
                All clear · {checked}
              </>
            )}
          </p>
        </div>
        <div className="sn-lh-head-acts">
          {ignoredN > 0 && !phone && (
            <Button variant="text" size="sm" icon="visibility" onClick={() => healthStore.clearIgnored()}>
              Show {fmtN(ignoredN)} ignored
            </Button>
          )}
          {phone ? (
            <IconButton icon="refresh" label="Check again" variant="filled" disabled={bulk.checking} onClick={() => void checkAgain()} />
          ) : (
            <Button variant="outlined" icon={bulk.checking ? 'progress_activity' : 'refresh'} disabled={bulk.checking} onClick={() => void checkAgain()}>
              {bulk.checking ? 'Checking…' : 'Check again'}
            </Button>
          )}
        </div>
      </header>
      {phone && ignoredN > 0 && (
        <div>
          <Button variant="text" size="sm" icon="visibility" onClick={() => healthStore.clearIgnored()}>
            Show {fmtN(ignoredN)} ignored
          </Button>
        </div>
      )}

      <div className="sn-lh-tiles" role="tablist" aria-label="Checks">
        {ISSUE_KINDS.map((k) => {
          const n = counts?.[k] ?? 0
          return (
            <button key={k} type="button" role="tab" aria-selected={kind === k} className={`sn-lh-tile ${kind === k ? 'is-on' : ''} ${counts && !n ? 'is-clear' : ''}`} onClick={() => setTab(k)}>
              <span className="ic">
                <Icon name={counts && !n ? 'check' : KINDS[k].icon} />
              </span>
              <b className="n">{!counts ? '…' : n ? fmtN(n) : phone ? '0' : 'Clear'}</b>
              <span className="t">{KINDS[k].label}</span>
              {!phone && <span className="s">{n ? ofText(k) : 'Nothing to fix'}</span>}
            </button>
          )
        })}
      </div>

      {!h || !data ? (
        <div className="sn-lh-list" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} width="100%" height={64} radius={8} />
          ))}
        </div>
      ) : (
        <Section kind={kind} h={h} c={data} phone={phone} />
      )}
    </div>
  )
}

function Section({ kind, h, c, phone }: { kind: IssueKind; h: HealthData; c: Catalogue; phone: boolean }) {
  const [shown, setShown] = useState(PAGE)
  const { lyricState, job } = useHealthState()
  useEffect(() => setShown(PAGE), [kind])
  const K = KINDS[kind]
  // a song leaves the list the moment its lyrics are found (they are written to Drive in batches a few
  // seconds later); songs LRCLIB doesn't know move to their own group below
  const todo = useMemo(() => h.lyrics.filter((t) => lyricState[t.id] !== 'found'), [h.lyrics, lyricState])
  const n = kind === 'lyrics' ? todo.length : issueCount(h)[kind]
  const notFound = kind === 'lyrics' ? h.lyricsNotFound.filter((t) => lyricState[t.id] !== 'found') : []

  const more = (len: number) =>
    len > shown ? (
      <Button variant="outlined" size="sm" icon="expand_more" onClick={() => setShown((s) => s + PAGE)}>
        Show {Math.min(PAGE, len - shown)} more · {fmtN(shown)} of {fmtN(len)}
      </Button>
    ) : null

  let rows: ReactNode
  switch (kind) {
    case 'cover':
      rows = (
        <>
          {h.covers.slice(0, shown).map((a) => (
            <CoverRow key={a.id} album={a} c={c} phone={phone} />
          ))}
          {more(h.covers.length)}
        </>
      )
      break
    case 'year':
      rows = (
        <>
          {h.years.slice(0, shown).map((a) => (
            <YearRow key={a.id} album={a} c={c} />
          ))}
          {more(h.years.length)}
        </>
      )
      break
    case 'genre':
      rows = (
        <>
          {h.genres.slice(0, shown).map((a) => (
            <GenreRow key={a.id} album={a} c={c} phone={phone} />
          ))}
          {more(h.genres.length)}
        </>
      )
      break
    case 'lyrics':
      rows = (
        <>
          {todo.slice(0, shown).map((t) => (
            <LyricsRow key={t.id} track={t} c={c} phone={phone} />
          ))}
          {more(todo.length)}
        </>
      )
      break
    case 'duplicate':
      rows = (
        <>
          {h.duplicates.slice(0, shown).map((g) => (
            <DupCard key={g.id} group={g} c={c} phone={phone} />
          ))}
          {more(h.duplicates.length)}
        </>
      )
      break
    case 'bitrate':
      rows = (
        <>
          {h.bitrate.slice(0, shown).map((b) => (
            <BitrateRow key={b.track.id} track={b.track} why={b.why} c={c} phone={phone} />
          ))}
          {more(h.bitrate.length)}
        </>
      )
      break
  }

  const bulkState = useBulk()
  const albumsFor = kind === 'cover' ? h.covers : kind === 'year' ? h.years : []
  const bulk =
    kind === 'lyrics' && todo.length > 0 && !job.running ? (
      <Button variant="outlined" size="sm" icon="travel_explore" onClick={() => void fetchLyrics(todo.map((t) => t.id))}>
        {phone ? 'Look up all' : `Look up all · ${fmtN(todo.length)}`}
      </Button>
    ) : (kind === 'cover' || kind === 'year') && albumsFor.length > 0 && !bulkState.running ? (
      <Button variant="outlined" size="sm" icon={kind === 'cover' ? 'image_search' : 'travel_explore'} onClick={() => void runBulk(kind, albumsFor)}>
        {kind === 'cover' ? (phone ? 'Find all' : `Find all covers · ${fmtN(albumsFor.length)}`) : phone ? 'Look up all' : `Look up all · ${fmtN(albumsFor.length)}`}
      </Button>
    ) : null

  return (
    <section className="sn-lh-sec">
      {n > 0 && (
        <div className="sn-lh-sec-head">
          <div>
            <h2>{K.title}</h2>
            <p>{K.hint}</p>
          </div>
          {bulk}
        </div>
      )}
      {kind === 'lyrics' && <LyricsJob />}
      {(kind === 'cover' || kind === 'year') && bulkState.kind === kind && <BulkJob />}
      <div className="sn-lh-list">
        {n > 0 ? (
          rows
        ) : (
          <div className="sn-lh-empty">
            <span className="ic">
              <Icon name="check" />
            </span>
            <b>{K.clear[0]}</b>
            <span>{K.clear[1]}</span>
          </div>
        )}
      </div>
      {kind === 'lyrics' && <NotFoundGroup songs={notFound} c={c} phone={phone} />}
    </section>
  )
}

/* ── Pieces ─────────────────────────────────────────── */

function NoCover() {
  return (
    <div className="sn-art sn-lh-nocover">
      <Icon name="image" />
    </div>
  )
}

function Spin() {
  return <Icon name="progress_activity" className="sn-lh-spin" />
}

/** One row (DS HlRow): art, what it is, why it's here, the fix, ignore. `fix` shows below the row. */
function Row({ art, title, sub, status, action, ignore, fix, onPlay }: { art: ReactNode; title: ReactNode; sub: ReactNode; status?: ReactNode; action?: ReactNode; ignore?: ReactNode; fix?: ReactNode; onPlay?: () => void }) {
  return (
    <div className={`sn-lh-row ${fix ? 'is-open' : ''}`}>
      <div
        className="sn-lh-row-main"
        onClick={(e) => {
          if (!onPlay || (e.target as HTMLElement).closest('a, button, input, form')) return
          onPlay()
        }}
      >
        {art}
        <div className="sn-lh-row-text">
          <b>{title}</b>
          <span>{sub}</span>
        </div>
        {status && <div className="sn-lh-row-status">{status}</div>}
        <div className="sn-lh-row-acts">
          {action}
          {ignore}
        </div>
      </div>
      {fix && <div className="sn-lh-fix">{fix}</div>}
    </div>
  )
}

function Ignore({ kind, id, label = 'Ignore on this device' }: { kind: IssueKind; id: string; label?: string }) {
  const toast = useToast()
  return (
    <IconButton
      icon="visibility_off"
      size="sm"
      bare
      label={label}
      title={label}
      onClick={() => {
        healthStore.ignore(kind, [id])
        toast.show({ icon: 'visibility_off', text: 'Ignored on this device', action: { label: 'Undo', onClick: () => healthStore.unignore(kind, [id]) } })
      }}
    />
  )
}

const albumSub = (a: Album, c: Catalogue) => {
  const n = Object.values(c.tracks).filter((t) => t.albumId === a.id).length
  return [a.artist, a.year ?? 'No year', plural(n, 'song', 'songs')].join(' · ')
}

const Note = ({ children, error }: { children: ReactNode; error?: boolean }) => (
  <div className={`sn-lh-fix-head ${error ? 'is-error' : ''}`}>
    <span>{children}</span>
  </div>
)

function useTrackPlay(track: Track) {
  const now = useNowPlaying()
  const isPlaying = now.id === track.id
  return {
    isPlaying,
    play: () => {
      if (isPlaying) playerStore.toggle()
      else playList([track.id], { kind: 'library', id: `health-${track.id}`, label: track.title })
    },
  }
}

/* ── Covers ─────────────────────────────────────────── */

function CoverRow({ album, c, phone }: { album: Album; c: Catalogue; phone: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [cands, setCands] = useState<CoverCandidate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [bad, setBad] = useState<Set<string>>(new Set())
  const file = useRef<HTMLInputElement>(null)

  const find = async () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    setError(null)
    if (cands) return
    try {
      setCands(await coverCandidates(album))
    } catch {
      setCands([])
      setError('Couldn’t reach MusicBrainz. Check your connection.')
    }
  }
  const save = async (src: Blob | string[], what: string) => {
    setBusy(true)
    setError(null)
    try {
      await setAlbumCover(album.id, src)
      toast.show({ icon: 'check', text: `Cover saved for “${album.title}”`, meta: what })
    } catch (e) {
      setError(errText(e))
      setBusy(false)
    }
  }
  const shownCands = (cands ?? []).filter((x) => !bad.has(x.id))

  return (
    <Row
      art={<NoCover />}
      title={<a href={albumHref(album.id)}>{album.title}</a>}
      sub={albumSub(album, c)}
      action={
        <Button variant={open ? 'text' : 'outlined'} size="sm" icon={open ? undefined : 'image_search'} disabled={busy} onClick={() => void find()}>
          {open ? 'Close' : phone ? 'Find' : 'Find cover'}
        </Button>
      }
      ignore={<Ignore kind="cover" id={album.id} />}
      fix={
        open && (
          <>
            <div className="sn-lh-fix-head">
              <span>{cands === null ? 'Looking for covers…' : shownCands.length ? `${plural(shownCands.length, 'match', 'matches')} for “${album.title}”` : error ? '' : 'No match found online. Choose an image file instead.'}</span>
              <Button variant="text" size="sm" icon="upload_file" disabled={busy} onClick={() => file.current?.click()}>
                Choose a file
              </Button>
              <input
                ref={file}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void save(f, 'From your file')
                }}
              />
            </div>
            {cands === null ? (
              <div className="sn-lh-covers">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} width="100%" height={150} radius={6} />
                ))}
              </div>
            ) : (
              shownCands.length > 0 && (
                <div className="sn-lh-covers">
                  {shownCands.map((x, i) => (
                    <button key={x.id} type="button" className={`sn-lh-cover ${i === 0 ? 'is-best' : ''}`} disabled={busy} onClick={() => void save(x.full, x.source)} title={x.caption}>
                      <span className="sn-art">
                        <img src={x.thumb} alt="" onError={() => setBad((s) => new Set(s).add(x.id))} />
                      </span>
                      <b>{x.source}</b>
                      <span>{x.caption}</span>
                    </button>
                  ))}
                </div>
              )
            )}
            {busy && (
              <Note>
                <Spin /> Saving the cover…
              </Note>
            )}
            {error && <Note error>{error}</Note>}
          </>
        )
      }
    />
  )
}

/* ── Year ───────────────────────────────────────────── */

function YearRow({ album, c }: { album: Album; c: Catalogue }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sugg, setSugg] = useState<YearSuggestion[] | null>(null)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)

  const look = async () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    setError(null)
    if (sugg) return
    try {
      setSugg(await yearSuggestions(album))
    } catch {
      setSugg([])
      setError('Couldn’t reach MusicBrainz. Type the year instead.')
    }
  }
  const save = async (year: number) => {
    setBusy(true)
    setError(null)
    try {
      const prev = await setAlbumYear(album.id, year)
      toast.show({ icon: 'check', text: `Year ${year} saved for “${album.title}”`, action: { label: 'Undo', onClick: () => void setAlbumYear(album.id, prev ?? null).catch(() => undefined) } })
    } catch (e) {
      setError(errText(e))
      setBusy(false)
    }
  }
  const typedYear = Number(typed)
  const valid = /^\d{4}$/.test(typed) && typedYear >= 1900 && typedYear <= new Date().getFullYear() + 1

  return (
    <Row
      art={<Art fileId={album.cover} />}
      title={<a href={albumHref(album.id)}>{album.title}</a>}
      sub={albumSub(album, c)}
      action={
        <Button variant={open ? 'text' : 'outlined'} size="sm" icon={open ? undefined : 'travel_explore'} disabled={busy} onClick={() => void look()}>
          {open ? 'Close' : 'Look up'}
        </Button>
      }
      ignore={<Ignore kind="year" id={album.id} />}
      fix={
        open && (
          <>
            <Note>{sugg === null ? 'Looking it up…' : sugg.length ? 'Found online' : error ? '' : 'Nothing found online for this title. Type the year.'}</Note>
            {sugg === null && <Skeleton width={320} height={48} radius={8} />}
            {sugg && sugg.length > 0 && (
              <div className="sn-lh-years">
                {sugg.map((s) => (
                  <button key={`${s.year}-${s.source}`} type="button" className="sn-lh-year" disabled={busy} onClick={() => void save(s.year)}>
                    <b>{s.year}</b>
                    <span>
                      <span className="t">{s.title || album.title}</span>
                      <span>{s.source}</span>
                    </span>
                    <Icon name="chevron_right" />
                  </button>
                ))}
              </div>
            )}
            <form
              className="sn-lh-type"
              onSubmit={(e) => {
                e.preventDefault()
                if (valid) void save(typedYear)
              }}
            >
              <span>Or type it</span>
              <input className="sn-lh-input" inputMode="numeric" maxLength={4} placeholder="Year" aria-label="Year" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} />
              <Button variant="primary" size="sm" type="submit" disabled={!valid || busy}>
                Save
              </Button>
            </form>
            {error && <Note error>{error}</Note>}
          </>
        )
      }
    />
  )
}

/* ── Genre ──────────────────────────────────────────── */

function GenreRow({ album, c, phone }: { album: Album; c: Catalogue; phone: boolean }) {
  const toast = useToast()
  const { doc } = useGenres()
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const sugg = useMemo(() => (open ? genreSuggestions(c, doc, album) : null), [open, c, doc, album])
  const has = (g: string) => pick.some((x) => x.toLowerCase() === g.toLowerCase())
  const toggle = (g: string) => setPick((p) => (has(g) ? p.filter((x) => x.toLowerCase() !== g.toLowerCase()) : [...p, g]))
  const save = (list: string[]) => {
    if (!list.length) return
    setAlbumGenres(album.id, list)
    toast.show({ icon: 'check', text: `Genre saved for “${album.title}”`, meta: list.join(', '), action: { label: 'Undo', onClick: () => setAlbumGenres(album.id, []) } })
  }
  const addTyped = () => {
    const g = typed.trim()
    if (!g) return
    if (!has(g)) setPick((p) => [...p, g])
    setTyped('')
  }
  const chip = (g: string) => (
    <Chip key={g} check selected={has(g)} onClick={() => toggle(g)}>
      {g}
    </Chip>
  )
  const typedExtra = pick.filter((g) => !sugg?.fromArtist.includes(g) && !sugg?.common.includes(g))

  return (
    <Row
      art={<Art fileId={album.cover} />}
      title={<a href={albumHref(album.id)}>{album.title}</a>}
      sub={albumSub(album, c)}
      action={
        <Button variant={open ? 'text' : 'outlined'} size="sm" icon={open ? undefined : 'sell'} onClick={() => setOpen((o) => !o)}>
          {open ? 'Close' : phone ? 'Set' : 'Set genre'}
        </Button>
      }
      ignore={<Ignore kind="genre" id={album.id} />}
      fix={
        open &&
        sugg && (
          <>
            {sugg.fromArtist.length > 0 && (
              <div className="sn-lh-gsec">
                <span className="sn-lh-k">On {album.artist}’s other albums</span>
                <div className="sn-lh-chips">{sugg.fromArtist.map(chip)}</div>
              </div>
            )}
            {sugg.common.length > 0 && (
              <div className="sn-lh-gsec">
                <span className="sn-lh-k">Most used in your library</span>
                <div className="sn-lh-chips">{[...sugg.common, ...typedExtra].map(chip)}</div>
              </div>
            )}
            <form
              className="sn-lh-type"
              onSubmit={(e) => {
                e.preventDefault()
                if (typed.trim()) addTyped()
                else save(pick)
              }}
            >
              <input className="sn-lh-input sn-lh-input--wide" placeholder="Type another genre" aria-label="Genre" value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={addTyped} />
              <span className="sn-lh-picked">{pick.length ? `Saves as ${pick.join(', ')}` : 'Pick or type at least one'}</span>
              <Button variant="primary" size="sm" disabled={!pick.length} onClick={() => save(pick)}>
                Save
              </Button>
            </form>
          </>
        )
      }
    />
  )
}

/* ── Lyrics ─────────────────────────────────────────── */

function LyricsJob() {
  const { job } = useHealthState()
  const tail = [job.missed ? `${fmtN(job.missed)} not on LRCLIB` : '', job.failed ? `${fmtN(job.failed)} couldn’t be reached` : ''].filter(Boolean)
  let title: string
  let sub: string
  let icon: ReactNode = <Icon name="check_circle" className="ok" />
  if (job.running) {
    title = 'Looking up lyrics on LRCLIB'
    sub = `${fmtN(job.done)} of ${plural(job.total, 'song', 'songs')} · ${fmtN(job.found)} found so far · keeps going if you leave this page`
    icon = <Spin />
  } else if (job.offline) {
    title = 'LRCLIB isn’t answering'
    sub = 'Several requests in a row failed. Try again in a moment.'
    icon = <Icon name="cloud_off" />
  } else if (job.error) {
    title = 'Lyrics found, but they couldn’t be saved'
    sub = job.error
    icon = <Icon name="error" />
  } else if (job.total && job.done) {
    title = 'Done looking up lyrics'
    sub = [job.saved ? `${fmtN(job.saved)} found` : 'No new lyrics found', ...tail].join(' · ')
  } else return null
  return (
    <div className="sn-lh-job">
      <div className="sn-lh-job-top">
        {icon}
        <div>
          <b>{title}</b>
          <span>{sub}</span>
        </div>
        {job.running && (
          <Button variant="text" size="sm" onClick={cancelLyrics}>
            Stop
          </Button>
        )}
      </div>
      {job.running && (
        <span className="sn-lh-job-bar">
          <i style={{ width: `${job.total ? Math.min(100, (job.done / job.total) * 100) : 0}%` }} />
        </span>
      )}
    </div>
  )
}

/** Progress of "Find all covers" / "Look up all" years (pages/health/bulk.ts). */
function BulkJob() {
  const b = useBulk()
  const what = b.kind === 'cover' ? 'covers' : 'years'
  const tail = [b.missed ? `${fmtN(b.missed)} not found` : '', b.failed ? `${fmtN(b.failed)} couldn’t be saved` : ''].filter(Boolean)
  return (
    <div className="sn-lh-job">
      <div className="sn-lh-job-top">
        {b.running ? <Spin /> : b.error ? <Icon name="error" /> : <Icon name="check_circle" className="ok" />}
        <div>
          <b>{b.running ? (b.kind === 'cover' ? 'Finding covers' : 'Looking up years on MusicBrainz') : b.error ? `Stopped looking up ${what}` : `Done looking up ${what}`}</b>
          <span>
            {b.error ??
              (b.running
                ? `${fmtN(b.done)} of ${plural(b.total, 'album', 'albums')} · ${fmtN(b.fixed)} saved so far · keeps going if you leave this page`
                : [`${fmtN(b.fixed)} saved`, ...tail].join(' · '))}
          </span>
        </div>
        {b.running ? (
          <Button variant="text" size="sm" onClick={stopBulk}>
            Stop
          </Button>
        ) : (
          <IconButton icon="close" label="Dismiss" size="sm" onClick={clearBulk} />
        )}
      </div>
      {b.running && (
        <span className="sn-lh-job-bar">
          <i style={{ width: `${b.total ? Math.min(100, (b.done / b.total) * 100) : 0}%` }} />
        </span>
      )}
    </div>
  )
}

/** Songs LRCLIB had nothing for: kept out of the to-do list, folded by default. */
function NotFoundGroup({ songs, c, phone }: { songs: Track[]; c: Catalogue; phone: boolean }) {
  const [open, setOpen] = useState(false)
  const { job } = useHealthState()
  if (!songs.length) return null
  return (
    <>
      <button type="button" className="sn-lh-nf" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="search_off" />
        <div>
          <b>Not on LRCLIB · {plural(songs.length, 'song', 'songs')}</b>
          <span>Looked up already. Retry later, add lyrics to the file, or ignore the instrumentals.</span>
        </div>
        <Icon name={open ? 'expand_less' : 'expand_more'} />
      </button>
      {open && (
        <>
          <div>
            <Button variant="outlined" size="sm" icon="refresh" disabled={job.running} onClick={() => void fetchLyrics(songs.map((t) => t.id), { force: true })}>
              Retry all
            </Button>
          </div>
          <div className="sn-lh-list">
            {songs.map((t) => (
              <LyricsRow key={t.id} track={t} c={c} phone={phone} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

function LyricsRow({ track, c, phone }: { track: Track; c: Catalogue; phone: boolean }) {
  const { lyricState, misses } = useHealthState()
  const album = c.albums[track.albumId]
  const s = lyricState[track.id]
  const missed = !!misses[track.id]
  const { isPlaying, play } = useTrackPlay(track)
  const word = s === 'looking' ? 'Looking it up…' : s === 'none' || (missed && !s) ? 'Not on LRCLIB' : s === 'failed' ? 'Couldn’t reach LRCLIB' : s === 'error' ? 'Couldn’t save' : null
  const status =
    s === 'looking' ? (
      <span className="sn-lh-pill">
        <Spin />
        Looking
      </span>
    ) : word ? (
      <span className="sn-lh-pill is-muted">{word}</span>
    ) : undefined
  const retry = missed || s === 'failed' || s === 'error'
  return (
    <Row
      art={<Art fileId={album?.cover} hover="play" playing={isPlaying} />}
      title={track.title}
      sub={phone && word ? word : [track.artist, album?.title].filter(Boolean).join(' · ')}
      status={phone ? undefined : status}
      onPlay={play}
      action={
        <Button variant="outlined" size="sm" disabled={s === 'looking'} onClick={() => void fetchLyrics([track.id], { force: true })}>
          {retry ? 'Retry' : phone ? 'Find' : 'Look up'}
        </Button>
      }
      ignore={<Ignore kind="lyrics" id={track.id} label="Instrumental · ignore" />}
    />
  )
}

/* ── Duplicates ─────────────────────────────────────── */

function DupCard({ group, c, phone }: { group: DupGroup; c: Catalogue; phone: boolean }) {
  const toast = useToast()
  const now = useNowPlaying()
  const tracks = group.trackIds.map((id) => c.tracks[id]).filter(Boolean)
  if (tracks.length < 2) return null
  const keep = (id: string) => void removeFromLibraryOp(toast, { kind: 'track', trackIds: tracks.filter((t) => t.id !== id).map((t) => t.id) })
  const why = group.why === 'isrc' ? 'Same ISRC' : phone ? 'Same title and artist' : 'Same title, artist and length'

  return (
    <div className="sn-lh-dup">
      <div className="sn-lh-dup-head">
        <span className="sn-lh-pill">
          <Icon name="content_copy" />
          {why}
        </span>
        {!phone && <span className="sn-lh-k">{tracks.length} copies</span>}
        <span className="sp" />
        <Button variant="text" size="sm" onClick={() => healthStore.ignore('duplicate', [group.id])}>
          {tracks.length > 2 ? 'Keep all' : 'Keep both'}
        </Button>
      </div>
      {tracks.map((t, i) => {
        const album = c.albums[t.albumId]
        const k = kbpsOf(t)
        const isPlaying = now.id === t.id
        const play = () => (isPlaying ? playerStore.toggle() : playList([t.id], { kind: 'library', id: `dup-${t.id}`, label: t.title }))
        const facts = [t.flac?.bitDepth ? `${t.flac.bitDepth}-bit` : null, t.flac?.sampleRate ? `${t.flac.sampleRate / 1000} kHz` : null, k ? `${fmtN(k)} kbit/s` : null, t.flac?.size ? fmtBytes(t.flac.size) : null, hasLyrics(t) ? 'Lyrics' : null].filter(Boolean).join(' · ')
        return (
          <div key={t.id} className={`sn-lh-dup-row ${i === 0 ? 'is-best' : ''}`} onClick={(e) => !(e.target as HTMLElement).closest('a, button') && play()}>
            <Art fileId={album?.cover} hover="play" playing={isPlaying} />
            <div className="sn-lh-row-text">
              <b>
                {t.title}
                {i === 0 && (
                  <span className="sn-lh-best">
                    <Icon name="verified" />
                    Best copy
                  </span>
                )}
              </b>
              <span>{[album?.title ?? 'Unknown album', album?.year].filter(Boolean).join(' · ')}</span>
            </div>
            {!phone && (
              <div className="sn-lh-dup-facts">
                <QualityBadge kind={qualityKind('flac', t.flac?.bitDepth, t.flac?.sampleRate)}>{qualityLabel('flac', { bitDepth: t.flac?.bitDepth, sampleRate: t.flac?.sampleRate })}</QualityBadge>
                <span>{facts}</span>
              </div>
            )}
            {!phone && <span className="sn-lh-dur">{t.duration ? formatTime(t.duration) : '—'}</span>}
            <Button variant={i === 0 ? 'primary' : 'outlined'} size="sm" onClick={() => keep(t.id)}>
              {phone ? 'Keep' : 'Keep this one'}
            </Button>
          </div>
        )
      })}
    </div>
  )
}

/* ── Low quality ────────────────────────────────────── */

function BitrateRow({ track, why, c, phone }: { track: Track; why: string; c: Catalogue; phone: boolean }) {
  const toast = useToast()
  const album = c.albums[track.albumId]
  const { isPlaying, play } = useTrackPlay(track)
  const k = kbpsOf(track)
  const where = [track.artist, album?.title].filter(Boolean).join(' · ')
  return (
    <Row
      art={<Art fileId={album?.cover} hover="play" playing={isPlaying} />}
      title={track.title}
      sub={phone ? [k ? `${fmtN(k)} kbit/s` : null, why].filter(Boolean).join(' · ') : where}
      onPlay={play}
      status={
        phone ? undefined : (
          <div className="sn-lh-kbps">
            <span className="sn-lh-meter">
              <i style={{ width: `${Math.min(100, ((k ?? 0) / 1000) * 100)}%` }} />
              <b style={{ left: `${(LOW_KBPS / 1000) * 100}%` }} />
            </span>
            <span>
              {k ? <b>{fmtN(k)} kbit/s</b> : null}
              {k ? ' · ' : ''}
              {why}
            </span>
          </div>
        )
      }
      action={
        <Button
          variant="outlined"
          size="sm"
          icon={phone ? undefined : 'upload'}
          onClick={() => {
            uploadUi.show()
            toast.show({ icon: 'upload', text: `Drop a better copy of “${track.title}”`, meta: 'Replacing keeps your plays, likes and playlists', duration: 7000 })
          }}
        >
          Replace
        </Button>
      }
      ignore={<Ignore kind="bitrate" id={track.id} label="Sounds fine · ignore" />}
    />
  )
}
