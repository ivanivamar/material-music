/**
 * First run (DS FirstRun), before the shell can show. Steps across the top: Your music, Reading it, A few settings.
 *   LoadingLibrary  the first read of the library (progress, songs, albums / artists / Hi-Res / covers counting up,
 *                   covers filling in, Just found), then the optional settings (home city for concerts, follow your
 *                   artists' new releases, look up missing lyrics), then Start listening
 *   NoLibrary       nothing in Drive yet: "No music here yet"
 *   LibraryError    the library couldn't be read
 * Material Music reads its own folder (My Drive / Pelagic), so there is no folder to pick: "Your music" is done once it's found.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Art, Button, Glow, Toggle } from '../components/ui'
import { Icon } from '../design/icons'
import { MaterialMusicMark } from '../components/Logo'
import { libraryStats, libraryStore, useLibrary, type Catalogue } from '../state/library'
import { useMotion } from '../state/motion'
import { sessionStore, useSession } from '../state/session'
import { useIsPhone } from '../state/viewport'
import { settingsStore, useSettings } from '../state/settings'
import { concertsStore, searchCities, useConcerts, type City } from '../state/concerts'
import { releasesStore, useReleases } from '../state/releases'
import { Avatar } from '../mm/Sidebar'
import { albumInfos } from '../state/views'

const fmtN = (n: number) => n.toLocaleString('en-GB')

/** Counts up to the real totals once the catalogue is parsed (instant with reduced motion). */
function useCountUp(target: readonly number[], ms = 1600) {
  const motion = useMotion()
  const [k, setK] = useState(0)
  const key = target.join(',')
  const run = target.some((t) => t > 0)
  useEffect(() => {
    if (!run || !motion) return
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms)
      setK(p)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [run, key, motion, ms])
  const p = motion ? k : run ? 1 : 0
  const e = 1 - Math.pow(1 - p, 3)
  return [target.map((t) => Math.round(t * e)), run && p >= 1, p] as const
}

function FirstRun({ step, children }: { step: 'folder' | 'scan' | 'setup' | 'empty'; children: ReactNode }) {
  const phone = useIsPhone()
  const { account } = useSession()
  const at = { folder: 0, empty: 0, scan: 1, setup: 2 }[step]
  const steps = ['Your music', 'Reading it', 'A few settings']
  return (
    <div className={`sn-fr ${phone ? 'is-phone' : ''} is-${step}`}>
      <Glow className="sn-fr-glow" />
      <header className="sn-fr-top">
        <div className="sn-auth-brand">
          <MaterialMusicMark size={28} />
          <span>Material Music</span>
        </div>
        <ol className="sn-fr-steps">
          {steps.map((s, i) => (
            <li key={s} className={i < at ? 'is-done' : i === at ? 'is-now' : undefined}>
              <span className="n">{i < at ? <Icon name="check" /> : i + 1}</span>
              {!phone && <span>{s}</span>}
            </li>
          ))}
        </ol>
        {!phone && account && (
          <span className="sn-fr-acct">
            <Avatar size={28} />
            {account.name?.split(' ')[0] ?? account.email}
          </span>
        )}
      </header>
      <main className="sn-fr-main">{children}</main>
    </div>
  )
}

function Scan({ onNext }: { onNext: () => void }) {
  const lib = useLibrary()
  const phone = useIsPhone()
  const data: Catalogue | null = lib.status === 'ready' ? lib.data : null
  const stats = data ? libraryStats(data) : null
  const hires = useMemo(() => (data ? [...albumInfos(data).values()].filter((a) => (a.bitDepth ?? 16) > 16 || (a.sampleRate ?? 44100) > 48000).reduce((s, a) => s + a.tracks.length, 0) : 0), [data])
  const covers = useMemo(() => (data ? Object.values(data.albums).filter((a) => a.cover) : []), [data])
  const [[tracks, albums, artists, hi, cv], counted, p] = useCountUp(stats ? [stats.tracks, stats.albums, stats.artists, hires, covers.length] : [0, 0, 0, 0, 0])
  const done = !!stats && counted
  const pct = data ? Math.round(p * 100) : lib.total > 0 ? Math.round((lib.received / lib.total) * 60) : 8
  const latest = data && covers.length ? covers[Math.min(covers.length - 1, Math.floor(p * (covers.length - 1)))] : null
  const wall = covers.slice(0, phone ? 8 : 12)
  return (
    <section className="sn-fr-card sn-fr-scan">
      <span className="sn-fr-k">Step 2 of 3</span>
      <h1>{done ? 'Your library is ready' : 'Reading your library'}</h1>
      <p className="sn-fr-sub">Tags, covers and lengths come from your files. This only happens once; after that, changes come in the background.</p>
      <div className="sn-fr-bar">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="sn-fr-count">
        <b>{stats ? `${fmtN(tracks)} of ${fmtN(stats.tracks)} songs` : lib.total ? `${(lib.received / 1048576).toFixed(1)} of ${(lib.total / 1048576).toFixed(1)} MB` : 'Looking for your library…'}</b>
        <span>{done ? 'Done' : 'Almost there'}</span>
      </div>
      <div className="sn-fr-stats">
        {(
          [
            ['album', albums, 'albums'],
            ['person', artists, 'artists'],
            ['high_quality', hi, 'Hi-Res songs'],
            ['image', cv, 'covers'],
          ] as const
        ).map(([icon, n, label]) => (
          <div key={label}>
            <Icon name={icon} />
            <b>{fmtN(n)}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {wall.length > 0 && (
        <div className="sn-fr-wall">
          {wall.map((a, i) => (
            <div key={a.id} className={`sn-fr-tile ${i >= Math.round(p * wall.length) ? 'is-pending' : ''}`}>
              <Art fileId={a.cover} />
            </div>
          ))}
        </div>
      )}
      <div className="sn-fr-acts">
        {latest && (
          <span className="sn-fr-latest">
            Just found: <b>{latest.title}</b> · {latest.artist}
          </span>
        )}
        <Button variant="primary" icon="arrow_forward" disabled={!done} onClick={onNext}>
          Continue
        </Button>
      </div>
    </section>
  )
}

function CityField() {
  const cs = useConcerts()
  const home = cs.doc.home[0]
  const [q, setQ] = useState(home?.name ?? '')
  const [hits, setHits] = useState<City[]>([])
  useEffect(() => {
    if (!q.trim() || q === home?.name) return setHits([])
    const ctl = new AbortController()
    const t = window.setTimeout(() => void searchCities(q, ctl.signal).then(setHits).catch(() => setHits([])), 300)
    return () => {
      window.clearTimeout(t)
      ctl.abort()
    }
  }, [q, home?.name])
  return (
    <div className="sn-fr-cityw">
      <label className="sn-fr-city">
        <Icon name="location_city" />
        <input value={q} placeholder="Your city" aria-label="Home city" onChange={(e) => setQ(e.target.value)} />
      </label>
      {hits.length > 0 && (
        <div className="sn-menu sn-fr-cities">
          {hits.slice(0, 5).map((c) => (
            <button
              key={`${c.name}${c.lat}`}
              type="button"
              className="sn-menu-item"
              onClick={() => {
                concertsStore.setHome(c)
                setQ(c.name)
                setHits([])
              }}
            >
              {c.name}
              {c.country ? `, ${c.country}` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Setup({ onDone }: { onDone: () => void }) {
  const s = useSettings()
  const rs = useReleases()
  const lib = useLibrary()
  const ids = lib.data ? Object.keys(lib.data.artists) : []
  const following = ids.length > 0 && ids.every((id) => !rs.doc.muted[id]?.[0])
  return (
    <section className="sn-fr-card">
      <span className="sn-fr-k">Step 3 of 3 · all optional</span>
      <h1>A few things before you start</h1>
      <p className="sn-fr-sub">You can change any of these later in Settings.</p>
      <div className="sn-fr-set">
        <div className="sn-fr-setrow">
          <Icon name="confirmation_number" />
          <div>
            <b>Concerts near you</b>
            <span>Shows from artists in your library. No GPS: just your city.</span>
          </div>
          <CityField />
        </div>
        <div className="sn-fr-setrow">
          <Icon name="new_releases" />
          <div>
            <b>New releases</b>
            <span>Follow every artist in your library, so their new albums show up.</span>
          </div>
          <Toggle label="Follow artists in your library" checked={following} onChange={(on) => ids.forEach((id) => releasesStore.setMuted(id, !on))} />
        </div>
        <div className="sn-fr-setrow">
          <Icon name="lyrics" />
          <div>
            <b>Missing lyrics</b>
            <span>Look up lyrics online for songs you upload without them.</span>
          </div>
          <Toggle label="Look up missing lyrics" checked={s.fetchLyrics} onChange={(v) => settingsStore.set('fetchLyrics', v)} />
        </div>
      </div>
      <div className="sn-fr-acts">
        <Button variant="text" onClick={onDone}>
          Skip
        </Button>
        <Button variant="primary" icon="check" onClick={onDone}>
          Start listening
        </Button>
      </div>
    </section>
  )
}

export function LoadingLibrary({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<'scan' | 'setup'>('scan')
  return <FirstRun step={step}>{step === 'scan' ? <Scan onNext={() => setStep('setup')} /> : <Setup onDone={onDone} />}</FirstRun>
}

export function NoLibrary() {
  const { refreshing, status } = useLibrary()
  const { pending } = useSession()
  const phone = useIsPhone()
  const busy = refreshing || status === 'loading'
  return (
    <FirstRun step="empty">
      <section className="sn-fr-card sn-fr-empty">
        <div className="sn-drop-tile">
          <Icon name="library_music" />
        </div>
        <h1>No music here yet</h1>
        <p className="sn-fr-sub">
          {phone
            ? 'There is no Material Music library on this account yet. Open Material Music on a computer to add your albums, then check again.'
            : 'There is no Material Music library on this account yet. Add your albums on the Upload page or with the importer on your computer, then check again.'}
        </p>
        <div className="sn-fr-acts is-center">
          <Button variant="outlined" icon="switch_account" disabled={pending} onClick={() => void sessionStore.signIn({ switchAccount: true })}>
            Use another account
          </Button>
          <Button variant="primary" icon="refresh" disabled={busy} onClick={() => void libraryStore.sync()}>
            {busy ? 'Checking…' : 'Check again'}
          </Button>
        </div>
      </section>
    </FirstRun>
  )
}

export function LibraryError() {
  const { error, status } = useLibrary()
  const { pending } = useSession()
  const busy = status === 'loading'
  return (
    <FirstRun step="folder">
      <section className="sn-fr-card sn-fr-empty">
        <div className="sn-drop-tile">
          <Icon name="cloud_off" />
        </div>
        <h1>Couldn’t reach your library</h1>
        <p className="sn-fr-sub">Material Music couldn’t load your library from the cloud. Check your connection and try again.</p>
        {error && <p className="sn-fr-fine">{error}</p>}
        <div className="sn-fr-acts is-center">
          <Button variant="outlined" icon="switch_account" disabled={pending} onClick={() => void sessionStore.signIn({ switchAccount: true })}>
            Use another account
          </Button>
          <Button variant="primary" icon="refresh" disabled={busy} onClick={() => void libraryStore.sync({ force: true })}>
            Try again
          </Button>
        </div>
      </section>
    </FirstRun>
  )
}
