/**
 * First run, before the app itself can show: Your music (finding it), Reading it (your covers pass one by one
 * and light the page), A few settings. Also what stands there when there is no library yet, or it can't be read.
 */
import { winH } from '../design/scale'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { useCover } from '../lib/covers'
import { concertsStore, searchCities, useConcerts, type City } from '../state/concerts'
import { libraryStats, libraryStore, useLibrary, type Album, type Catalogue } from '../state/library'
import { isFollowing, releasesStore, useReleases } from '../state/releases'
import { sessionStore, useSession } from '../state/session'
import { settingsStore, useSettings } from '../state/settings'
import { useUpload } from '../state/upload'
import { useIsPhone } from '../state/viewport'
import { albumInfos } from '../state/views'
import { Background, BackgroundChoice } from './Background'
import { still } from './fx'
import { Sw, Sym, cx, useGlow, Chip } from './kit'
import { MenuChoice } from './LookChoice'
import { useOutside } from './outside'
import { Avatar } from './Sidebar'
import { Logo, StartPage } from './Start'
import { useTheme } from './theme'
import { UploadHost } from './Upload'
import { Wavy } from './Wavy'

const nf = (n: number) => Math.round(n).toLocaleString('en-US')
const STEPS = ['Your music', 'Reading it', 'A few settings']

function Frame({ step, done, rise, tint, back, children }: { back?: ReactNode; step: 0 | 1 | 2; done?: boolean; rise?: boolean; tint?: string | null; children: ReactNode }) {
  const phone = useIsPhone()
  const { account } = useSession()
  return (
    <StartPage rise={rise} tint={tint} back={back}>
      <header className="fhd">
        <div className="fbr">
          <Logo size={30} />
          Material Music
        </div>
        {phone ? (
          <div className="fwh">{step + 1} of 3</div>
        ) : (
          <>
            <ol className="fst">
              {STEPS.map((l, i) => (
                <li key={l} className={i === step ? 'on' : undefined} aria-current={i === step ? 'step' : undefined}>
                  {(i < step || (i === step && done)) && <Sym name="check" size={20} />}
                  {l}
                </li>
              ))}
            </ol>
            <div className="fwh">
              {account && (
                <>
                  {account.name?.split(' ')[0] || account.email}
                  <Avatar size={40} />
                </>
              )}
            </div>
          </>
        )}
      </header>
      {children}
    </StartPage>
  )
}

/* ── Reading it ─────────────────────────────────────── */

/** how many covers pass, and how long each stays in the middle */
const SHOWN = 11
const EACH = 480

/** One cover per artist first, the newest albums, so the row looks like your library. */
function pickCovers(c: Catalogue): Album[] {
  const all = Object.values(c.albums).filter((a) => a.cover).sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''))
  const seen = new Set<string>()
  const first = all.filter((a) => !seen.has(a.artistId) && seen.add(a.artistId))
  return [...first, ...all.filter((a) => !first.includes(a))].slice(0, SHOWN)
}

const useHeight = () => {
  const [h, setH] = useState(winH)
  useEffect(() => {
    const on = () => setH(winH())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return h
}

function Tile({ a, got, style, onColour }: { a: Album; got: boolean; style: CSSProperties; onColour?: (c: string) => void }) {
  const url = useCover(a.cover)
  const col = useGlow(url)
  const tell = useRef(onColour)
  useEffect(() => {
    tell.current = onColour
  })
  const mid = !!onColour
  useEffect(() => {
    if (mid && url) tell.current?.(col)
  }, [mid, url, col])
  return (
    <span className={cx('ctl', got && url && 'got')} style={style}>
      {url && <img src={url} alt="" />}
    </span>
  )
}

function Reading({ data, onNext }: { data: Catalogue; onNext: () => void }) {
  const phone = useIsPhone()
  const tall = useHeight()
  const stats = libraryStats(data)
  const albums = useMemo(() => pickCovers(data), [data])
  const hires = useMemo(() => [...albumInfos(data).values()].filter((a) => (a.bitDepth ?? 16) > 16 || (a.sampleRate ?? 44100) > 48000).reduce((s, a) => s + a.tracks.length, 0), [data])
  const covers = useMemo(() => Object.values(data.albums).filter((a) => a.cover).length, [data])
  const n = Math.max(albums.length, 4)
  const [at, setAt] = useState(() => (still() ? n : 0))
  const [tint, setTint] = useState<string | null>(null)
  useEffect(() => {
    if (at >= n) return
    const t = window.setTimeout(() => setAt(at + 1), at ? EACH : 400)
    return () => window.clearTimeout(t)
  }, [at, n])
  const p = Math.min(1, at / n)
  const done = p >= 1
  const k = Math.min(albums.length, at) - 1
  const mid = done ? Math.floor((albums.length - 1) / 2) : Math.max(0, k)
  const big = Math.round(phone ? tall < 760 ? 124 : Math.min(230, tall * 0.251) : Math.max(150, Math.min(300, tall * 0.278)))
  const scale = phone ? 0.56 : 0.6
  const gap = phone ? 14 : 22
  const small = big * scale
  const cur = k >= 0 ? albums[mid] : undefined
  const nums: [string, number][] = [
    ['albums', stats.albums],
    ['artists', stats.artists],
    ['Hi-Res songs', hires],
    ['covers', covers],
  ]
  return (
    <Frame step={1} done={done} tint={tint}>
      <main className="fmn" style={{ ['--big' as string]: `${big}px` }}>
        {albums.length > 0 && (
          <>
            <div className="cst" aria-hidden="true">
              {albums.map((a, i) => {
                const d = i - mid
                const far = Math.abs(d)
                const x = d ? Math.sign(d) * (big / 2 + small / 2 + gap + (far - 1) * (small + gap)) : 0
                return <Tile key={a.id} a={a} got={i <= k} onColour={d === 0 && i <= k ? setTint : undefined} style={{ transform: `translateX(${x.toFixed(1)}px) scale(${d ? scale : 1})`, opacity: far > (phone ? 2 : 5) ? 0 : 1 }} />
              })}
            </div>
            <p className="cfd">
              {cur?.title}
              <span className="cfa">{cur?.artist}</span>
            </p>
          </>
        )}
        <h1>{done ? 'Your library is ready' : 'Reading your library'}</h1>
        <p className="sub">{done ? 'New music comes in by itself from now on.' : 'This only happens once.'}</p>
        <div className="fbar" role="progressbar" aria-label="Reading your library" aria-valuenow={Math.round(p * 100)}>
          <Wavy pct={p * 100} run={!done} />
        </div>
        <div className="fct">
          <span>
            <b>{nf(stats.tracks * p)}</b> of {nf(stats.tracks)} songs
          </span>
          <span>{Math.round(p * 100)}%</span>
        </div>
        <dl className="fss">
          {nums.map(([l, v]) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>{nf(v * p)}</dd>
            </div>
          ))}
        </dl>
        <div className={cx('sact', done ? 'in1' : 'gone')}>
          <Chip lead className="go1 nx" onClick={onNext}>
            Continue
          </Chip>
        </div>
      </main>
    </Frame>
  )
}

/* ── A few settings ─────────────────────────────────── */

function CityBox() {
  const home = useConcerts().doc.home[0]
  const [q, setQ] = useState(home?.name ?? '')
  const [hits, setHits] = useState<City[]>([])
  const box = useRef<HTMLDivElement>(null)
  const set = !!home && q === home.name
  useEffect(() => {
    if (!q.trim() || set) return setHits([])
    const ctl = new AbortController()
    const t = window.setTimeout(() => void searchCities(q, ctl.signal).then((c) => setHits(c.slice(0, 4))).catch(() => setHits([])), 250)
    return () => {
      window.clearTimeout(t)
      ctl.abort()
    }
  }, [q, set])
  useOutside(hits.length > 0, (el) => !!box.current?.contains(el), () => setHits([]))
  const pick = (c: City) => {
    concertsStore.setHome(c)
    setQ(c.name)
    setHits([])
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && hits[0]) pick(hits[0])
    else if (e.key === 'Escape') setHits([])
  }
  return (
    <div className="cty" ref={box}>
      <label className="pill sfld">
        <Sym name="location_on" size={22} />
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Your city" aria-label="Your city" autoComplete="off" />
        {set && (
          <span className="cok">
            <Sym name="check_circle-fill" />
          </span>
        )}
      </label>
      {hits.length > 0 && (
        <div className="pill pop ctm" role="listbox" aria-label="Cities">
          {hits.map((c) => (
            <button key={`${c.lat},${c.lon}`} type="button" className="nv" role="option" aria-selected={false} onClick={() => pick(c)}>
              {c.name}
              <span className="ctp mm-1">{[c.admin !== c.name && c.admin, c.country].filter(Boolean).join(', ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const SwitchLine = ({ title, text, on, onClick }: { title: string; text: string; on: boolean; onClick: () => void }) => (
  <div className="sro">
    <div className="srb">
      <span className="stx">
        <span id={title}>{title}</span>
        <small>{text}</small>
      </span>
      <Sw on={on} by={title} onClick={onClick} />
    </div>
  </div>
)

function Setup({ data, onDone }: { data: Catalogue; onDone: () => void }) {
  const s = useSettings()
  const { doc } = useReleases()
  const ids = useMemo(() => Object.keys(data.artists), [data])
  const following = ids.length > 0 && ids.every((id) => isFollowing(doc, id))
  const phone = useIsPhone()
  const dark = useTheme() === 'dark'
  // nothing plays yet: the newest album stands for the cover
  const album = useMemo(() => pickCovers(data)[0], [data])
  const col = useGlow(useCover(album?.cover ?? null))
  return (
    <Frame step={2} back={!phone && <Background dark={dark} col={col} playing />}>
      <main className="fmn se in1">
        <h1>A few things before you start</h1>
        <p className="sub">All optional. You can change them later in Settings.</p>
        <div className="sgr fse">
          <div className="sro">
            <div className="srb cv">
              <span className="stx">
                <span>Concerts near you</span>
                <small>Shows by artists in your library. It only needs your city.</small>
              </span>
              <CityBox />
            </div>
          </div>
          <SwitchLine title="New releases" text="Follow every artist in your library, so their new music shows up." on={following} onClick={() => releasesStore.setFollowingAll(ids, !following)} />
          <SwitchLine title="Missing lyrics" text="Look them up online for songs that come without them." on={s.fetchLyrics} onClick={() => settingsStore.set('fetchLyrics', !s.fetchLyrics)} />
          {!phone && (
            <div className="sro">
              <div className="srb cv">
                <span className="stx">
                  <span>Menu</span>
                  <small>Your pages and playlists, at the side or along the top.</small>
                </span>
                <MenuChoice />
              </div>
            </div>
          )}
          {!phone && (
            <div className="sro">
              <div className="srb cv">
                <span className="stx">
                  <span>Background</span>
                  <small>Behind every page.</small>
                </span>
                <BackgroundChoice col={col} />
              </div>
            </div>
          )}
        </div>
        <div className="sact">
          <Chip className="go2" onClick={onDone}>
            Skip
          </Chip>
          <Chip lead className="go1 nx" onClick={onDone}>
            Start listening
          </Chip>
        </div>
      </main>
    </Frame>
  )
}

export function LoadingLibrary({ onDone }: { onDone: () => void }) {
  const lib = useLibrary()
  const [setup, setSetup] = useState(false)
  const data = lib.status === 'ready' ? lib.data : null
  const empty = !!data && !Object.keys(data.tracks).length
  // a library that was just started has nothing to read
  useEffect(() => {
    if (empty) onDone()
  }, [empty]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data || empty)
    return (
      <Frame step={0} rise>
        <main className="fmn mid">
          <Logo size={120} run />
          <h1 style={{ marginTop: 36 }}>Looking for your music</h1>
          <p className="sub">In the Pelagic folder in your Drive</p>
        </main>
      </Frame>
    )
  return setup ? <Setup data={data} onDone={onDone} /> : <Reading data={data} onNext={() => setSetup(true)} />
}

/* ── No library, or none within reach ───────────────── */

const OtherAccount = () => {
  const { pending } = useSession()
  return (
    <Chip className="go2" disabled={pending} onClick={() => void sessionStore.signIn({ switchAccount: true })}>
      Use another account
    </Chip>
  )
}

export function NoLibrary() {
  const phone = useIsPhone()
  const { albums, reading } = useUpload()
  const pick = useRef<(() => void) | null>(null)
  const [starting, setStarting] = useState(false)
  // albums dropped or chosen here: start the library, and the app opens with them in the upload popup
  useEffect(() => {
    if (phone || !albums.length || starting) return
    setStarting(true)
    void libraryStore.begin()
  }, [phone, albums.length, starting])
  const busy = starting || reading > 0
  return (
    <Frame step={0} rise={busy}>
      <main className="fmn mid in1">
        <span className="fem">
          <Sym name="library_music" size={64} />
        </span>
        <h1>{busy ? 'Reading your albums' : 'No music here yet'}</h1>
        <p className="sub w">{busy ? 'You can check them before anything is uploaded.' : phone ? 'Add your albums with Material Music on a computer, then check again.' : 'Drop your albums anywhere on this page, or choose their folders.'}</p>
        {!busy && (
          <div className="sact">
            {!phone && (
              <Chip lead className="go1 nx" onClick={() => pick.current?.()}>
                Choose folders
              </Chip>
            )}
            <Chip lead={phone} className={phone ? 'go1 nx' : 'go2'} onClick={() => void libraryStore.sync()}>
              Check again
            </Chip>
            <OtherAccount />
          </div>
        )}
      </main>
      {!phone && <UploadHost pick={pick} />}
    </Frame>
  )
}

export function LibraryError() {
  const { error } = useLibrary()
  return (
    <Frame step={0}>
      <main className="fmn mid in1">
        <span className="fem">
          <Sym name="cloud_off" size={64} />
        </span>
        <h1>Couldn’t reach your library</h1>
        <p className="sub w">Check your connection and try again. Your music is safe in your Drive.</p>
        {error && <p className="ferr">{error}</p>}
        <div className="sact">
          <Chip lead className="go1 nx" onClick={() => void libraryStore.sync({ force: true })}>
            Try again
          </Chip>
          <OtherAccount />
        </div>
      </main>
    </Frame>
  )
}
