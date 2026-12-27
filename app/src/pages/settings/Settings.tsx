/**
 * Settings (handoff `Settings.dc.html`, DJ section from the DJ handoff; original Material Music design, rolled
 * back from Material in Nov 2026). Everything saves the moment it changes; there is no Save button.
 *
 * Desktop: a 200px sticky column (SAVED AUTOMATICALLY · Settings · section list with a glowing dot on
 * the section in view) beside a 720px column of sections. Each section: 22px title + mono note over
 * a 1px rule, then 68px rows (label + mono hint left, control right).
 * Phone: a sticky header (‹ Settings · SAVED), mono section labels, segmented controls and sliders
 * full width under their row.
 *
 * Only rows that do something real are here. Unbuilt features (Opus 320, normalisation, crossfade,
 * output device, release notifications, lyric translation, lock-screen toggle, "Stop the DJ
 * when I play an album") remain hidden.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Chip, IconButton, LinearProgress, Segmented, Slider, StickyTitle, TextField, Toggle, useToast, type SegOption } from '../../components/ui'
import { Icon, type IconName } from '../../design/icons'
import type { MotionSetting, ParticleSetting } from '../../design/tokens'
import { DJ_TYPES, TYPE_LABEL, type DjType } from '../../dj/engine'
import { localFolder, useLocalFolder } from '../../lib/localFolder'
import { APP_VERSION, appUpdate, usePwa } from '../../lib/pwa'
import { isNative } from '../../native/bridge'
import { nativeUpdates, useNativeUpdates } from '../../native/updates'
import { go, href } from '../../shell/routes'
import { checkDrive } from '../../state/checkDrive'
import { djLearned, djStore, useDj } from '../../state/dj'
import { downloadsStore, libraryBytes, useDownloads, type DownloadQuality } from '../../state/downloads'
import { issueCount, ISSUE_KINDS, useHealth } from '../../state/health'
import { useLibrary, type Catalogue } from '../../state/library'
import { useMotion, useSystemReducedMotion } from '../../state/motion'
import { nextSweepAt, releasesStore, sweepTargets, useReleases } from '../../state/releases'
import { sessionStore, useSession } from '../../state/session'
import { settingsStore, useSettings, type StreamQuality } from '../../state/settings'
import { useIsPhone } from '../../state/viewport'
import { concertsStore, RADII, useConcerts, type Radius } from '../../state/concerts'
import { buildShows, cityLabel, lastUpdated, nearbyShows, radiusHint, updatedLabel } from '../../state/concertViews'
import { CitySearch } from '../concerts/parts'
import { fmtBytes, fmtN } from '../../state/views'
import { syncStore, useSync } from '../../sync/playerSync'
import { cloudAvailable, isMigratedHere, useCloud, whenCloud, type CloudStoreName, type MigrationDoc } from '../../sync/cloud'
import { listLegacyFiles, trashLegacyFiles, type LegacyFile } from '../../sync/legacyDrive'
import { useHistory } from '../../state/history'
import { usePlaylists } from '../../state/playlists'
import { downloadSpotifyCsv } from '../../state/spotifyExport'

/* ── Page ───────────────────────────────────────────── */

interface Ctx {
  phone: boolean
  /** the inline confirmation that's open (one at a time) */
  conf: string | null
  setConf: (id: string | null) => void
}
const SettingsCtx = createContext<Ctx>({ phone: false, conf: null, setConf: () => {} })

interface SectionDef {
  id: string
  label: string
  icon: IconName
  render: () => ReactNode
}

export function Settings() {
  const phone = useIsPhone()
  const motion = useMotion()
  const [conf, setConf] = useState<string | null>(null)
  const ctx = useMemo(() => ({ phone, conf, setConf }), [phone, conf])

  const sections: SectionDef[] = [
    { id: 'account', label: 'Account', icon: 'account_circle', render: () => <AccountSection /> },
    { id: 'library', label: 'Library', icon: 'library_music', render: () => <LibrarySection /> },
    { id: 'playback', label: 'Playback', icon: 'play_circle', render: () => <PlaybackSection /> },
    ...(isNative ? [{ id: 'downloads', label: 'Downloads', icon: 'download', render: () => <DownloadsSection /> } satisfies SectionDef] : []),
    { id: 'devices', label: 'Devices', icon: 'devices', render: () => <DevicesSection /> },
    { id: 'cloud', label: 'Cloud data', icon: 'cloud_done', render: () => <CloudSection /> },
    { id: 'new', label: 'New releases', icon: 'new_releases', render: () => <ReleasesSection /> },
    { id: 'concerts', label: 'Concerts', icon: 'confirmation_number', render: () => <ConcertsSection /> },
    { id: 'dj', label: 'DJ', icon: 'auto_awesome', render: () => <DjSection /> },
    { id: 'atmos', label: 'Appearance', icon: 'palette', render: () => <AtmosphereSection /> },
    { id: 'about', label: 'About', icon: 'info', render: () => <AboutSection /> },
  ]

  /* desktop: the section list follows the scroll position of the main column */
  const els = useRef(new Map<string, HTMLElement>())
  const [active, setActive] = useState('account')
  const ids = sections.map((s) => s.id).join()
  useEffect(() => {
    if (phone) return
    const main = document.getElementById('main')
    if (!main) return
    const order = ids.split(',')
    const onScroll = () => {
      const top = main.getBoundingClientRect().top
      let cur = order[0]
      for (const id of order) {
        const el = els.current.get(id)
        if (el && el.getBoundingClientRect().top - top <= 120) cur = id
      }
      if (main.scrollTop + main.clientHeight >= main.scrollHeight - 4) cur = order[order.length - 1]
      setActive(cur)
    }
    onScroll()
    main.addEventListener('scroll', onScroll, { passive: true })
    return () => main.removeEventListener('scroll', onScroll)
  }, [phone, ids])
  const jump = (id: string) => {
    const main = document.getElementById('main')
    const el = els.current.get(id)
    if (!main || !el) return
    const y = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 40
    main.scrollTo({ top: y, behavior: motion ? 'smooth' : 'auto' })
    setActive(id)
  }

  // #/settings?city (Artist page → On tour → Set city): straight to Concerts → Home city
  useEffect(() => {
    if (!/[?&]city\b/.test(window.location.hash)) return
    const t = window.setTimeout(() => jump('concerts'), 60)
    return () => window.clearTimeout(t)
  }, [])

  // Esc closes an open confirmation
  useEffect(() => {
    if (!conf) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setConf(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [conf])

  const [q, setQ] = useState('')
  const body = sections.map((sec) => (
    <section
      key={sec.id}
      className="sn-set-sec"
      aria-label={sec.label}
      data-sec={sec.id}
      ref={(el) => {
        if (el) els.current.set(sec.id, el)
        else els.current.delete(sec.id)
      }}
    >
      <div className="sn-set-sec-head">
        <Icon name={sec.icon} />
        <h2>{sec.label}</h2>
      </div>
      <div className="sn-set-card">{sec.render()}</div>
    </section>
  ))
  const head = (
    <header className="sn-set-head">
      <h1>Settings</h1>
      <span className="sn-set-saved">
        <Icon name="cloud_done" />
        Changes save automatically
      </span>
    </header>
  )
  const find = (
    <label className="sn-search sn-set-find">
      <Icon name="search" />
      <input type="search" placeholder="Find a setting" value={q} aria-label="Find a setting" onChange={(e) => setQ(e.target.value)} />
      {q && <IconButton icon="close" label="Clear" size="sm" onClick={() => setQ('')} />}
    </label>
  )
  // Find a setting: rows whose text doesn't match step back; sections with no match hide
  useEffect(() => {
    const root = document.querySelector('.sn-set')
    if (!root) return
    const k = q.trim().toLowerCase()
    root.querySelectorAll<HTMLElement>('.sn-set-sec').forEach((sec) => {
      let any = false
      sec.querySelectorAll<HTMLElement>('.sn-set-row').forEach((row) => {
        const hit = !k || (row.textContent ?? '').toLowerCase().includes(k)
        row.classList.toggle('is-hit', !!k && hit)
        row.hidden = !!k && !hit
        any ||= hit
      })
      sec.hidden = !any
    })
  }, [q])

  return (
    <SettingsCtx.Provider value={ctx}>
      {phone ? (
        <div className="sn-set is-phone">
          <StickyTitle title="Settings" sub="Changes save automatically" />
          {head}
          <div className="sn-set-findwrap">{find}</div>
          {body}
        </div>
      ) : (
        <div className="sn-set">
          <nav className="sn-set-nav" aria-label="Settings sections">
            {head}
            {find}
            <div className="sn-set-nav-list">
              {sections.map((sec) => (
                <button key={sec.id} type="button" className={`sn-set-nav-item ${!q && active === sec.id ? 'is-active' : ''}`} aria-current={active === sec.id ? 'true' : undefined} onClick={() => jump(sec.id)}>
                  <Icon name={sec.icon} filled={!q && active === sec.id} />
                  {sec.label}
                </button>
              ))}
            </div>
          </nav>
          <div className="sn-set-main">{body}</div>
        </div>
      )}
    </SettingsCtx.Provider>
  )
}

/* ── Building blocks ────────────────────────────────── */

const SECTION_TITLES = new Set(['Account', 'Library', 'Playback', 'Downloads', 'Devices', 'Cloud data', 'New releases', 'Concerts', 'DJ', 'Atmosphere', 'Appearance', 'About'])

/** A group of rows inside a section (some sections have more than one). */
function SectionGroup({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <>
      {SECTION_TITLES.has(label) ? note && <div className="sn-set-group is-note">{note}</div> : <div className="sn-set-group">{[label, note].filter(Boolean).join(' · ')}</div>}
      {children}
    </>
  )
}

interface RowProps {
  label: ReactNode
  hint?: ReactNode
  /** status dot before the hint */
  dot?: boolean
  muted?: boolean
  tile?: ReactNode
  round?: boolean
  /** right-hand control */
  control?: ReactNode
  /** segmented control / slider: right on desktop, full width under the row on the phone */
  wide?: ReactNode
  /** full width under the row (storage bar, progress line, chips, confirmation…) */
  below?: ReactNode
}

function Row({ label, hint, dot, muted, tile, round, control, wide, below }: RowProps) {
  const { phone } = useContext(SettingsCtx)
  return (
    <div className={`sn-set-row ${phone && wide ? 'is-wide' : ''} ${tile != null ? 'sn-set-account' : ''}`}>
      {tile != null && <span className={`sn-art sn-set-tile ${round ? 'sn-art--round' : ''}`}>{tile}</span>}
      <div className="sn-set-text">
        <div className={`t ${muted ? 'sn-t-muted' : ''}`}>{label}</div>
        {hint && (
          <div className="s">
            {dot && <span className="sn-set-dot" aria-hidden />}
            {hint}
          </div>
        )}
      </div>
      {(control || (wide && !phone)) && (
        <div className="sn-set-ctl">
          {!phone && wide}
          {control}
        </div>
      )}
      {phone && wide && <div className="sn-set-wide">{wide}</div>}
      {below && <div className="sn-set-below">{below}</div>}
    </div>
  )
}

function Act({ children, onClick, danger, disabled }: { children: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Button variant="outlined" size="sm" className={danger ? 'is-danger-text' : undefined} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}

function ValueBtn({ children, onClick, open, label }: { children: ReactNode; onClick?: () => void; open?: boolean; label?: string }) {
  if (!onClick) return <span className="sn-set-value is-static">{children}</span>
  return (
    <button type="button" className={`sn-set-value ${open ? 'is-open' : ''}`} aria-expanded={open} aria-label={label} onClick={onClick}>
      {children}
      <Icon name="chevron_right" />
    </button>
  )
}

function SliderCtl({ label, value, shown, onChange, disabled, step }: { label: string; value: number; shown: string; onChange: (v: number) => void; disabled?: boolean; step?: number }) {
  return (
    <div className={`sn-set-slider ${disabled ? 'is-off' : ''}`}>
      <Slider label={label} value={value} step={step} onChange={onChange} valueText={() => shown} />
      <span>{shown}</span>
    </div>
  )
}

/** Inline "are you sure" under a row (handoff: red outline, Cancel · red button). */
function useConfirm(id: string) {
  const { conf, setConf } = useContext(SettingsCtx)
  return {
    open: conf === id,
    ask: () => setConf(id),
    box: (text: string, btn: string, run: () => void) =>
      conf === id ? (
        <div className="sn-set-confirm" role="alertdialog" aria-label={text}>
          <Icon name="error" />
          <span>{text}</span>
          <div className="acts">
            <Button variant="text" size="sm" onClick={() => setConf(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="is-danger"
              autoFocus
              onClick={() => {
                setConf(null)
                run()
              }}
            >
              {btn}
            </Button>
          </div>
        </div>
      ) : null,
  }
}

const initials = (s: string) =>
  s
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
/** "21:40" today, else "14 OCT 21:40" */
function stamp(ms: number): string {
  const d = new Date(ms)
  return d.toDateString() === new Date().toDateString() ? clock(d) : `${d.getDate()} ${MON[d.getMonth()]} ${clock(d)}`
}

/* ── Account ────────────────────────────────────────── */

function AccountSection() {
  const { account, status } = useSession()
  const toast = useToast()
  const c = useConfirm('signout')
  const expired = status === 'expired'
  return (
    <SectionGroup label="Account" note="Google">
      <Row
        tile={account?.photo ? <img src={account.photo} alt="" referrerPolicy="no-referrer" /> : initials(account?.name || account?.email || '?')}
        round
        label={account?.email ?? 'Signed in'}
        hint={expired ? 'Google · session expired' : `Google · signed in${account?.name ? ` as ${account.name}` : ''}`}
        dot={!expired}
        control={
          <>
            {expired && <Act onClick={() => void sessionStore.signIn()}>Sign in again</Act>}
            <Act danger onClick={c.ask}>
              Sign out
            </Act>
          </>
        }
        below={c.box('Sign out? Material Music forgets this library on this device until you sign in again.', 'Sign out', () => {
          sessionStore.signOut()
          toast.show({ icon: 'check', text: 'Signed out.' })
        })}
      />
      <Row
        label="Switch account"
        hint="Sign in with another Google account"
        control={<ValueBtn label="Switch account" onClick={() => void sessionStore.signIn({ switchAccount: true })}>{null}</ValueBtn>}
      />
    </SectionGroup>
  )
}

/* ── Library ────────────────────────────────────────── */

function libraryCounts(c: Catalogue) {
  let flac = 0
  for (const t of Object.values(c.tracks)) flac += t.flac?.size ?? 0
  return { albums: Object.keys(c.albums).length, tracks: Object.keys(c.tracks).length, flac }
}

function LibrarySection() {
  const lib = useLibrary()
  const local = useLocalFolder()
  const s = useSettings()
  const toast = useToast()
  const { phone } = useContext(SettingsCtx)
  const counts = useMemo(() => (lib.data ? libraryCounts(lib.data) : null), [lib.data])
  const expired = useSession().status === 'expired'
  const desktopFolder = !isNative && localFolder.supported
  const linked = local.status !== 'none' && local.status !== 'unsupported' && local.status !== 'loading'
  const health = useHealth()
  const issues = health ? ISSUE_KINDS.reduce((n, k) => n + issueCount(health)[k], 0) : null

  const link = async () => {
    if (!lib.data) return
    try {
      const r = await localFolder.link(lib.data)
      if (r) toast.show({ icon: 'check', text: `FLAC now plays from “${r.name}”.`, meta: `${r.found} of ${r.probed} sample tracks found` })
    } catch (e) {
      toast.show({ icon: 'alert', tone: 'danger', text: (e as Error).message, meta: 'Local folder', duration: 8000 })
    }
  }

  const playlists = usePlaylists()
  const exportSpotify = () => {
    if (!lib.data) return
    const out = downloadSpotifyCsv(lib.data, playlists.list)
    toast.show({
      icon: 'download',
      text: 'Export saved. Upload it at tunemymusic.com, then choose Spotify.',
      meta: `${fmtN(out.albums)} albums · ${fmtN(out.artists)} artists · ${fmtN(out.liked)} liked · ${fmtN(out.playlists)} playlists`,
      duration: 8000,
    })
  }

  const albums = counts ? `${fmtN(counts.albums)} albums` : ''
  const folderState = local.status === 'prompt' ? 'Asks for access on play' : local.status === 'denied' ? 'Access denied' : 'Connected'

  return (
    <SectionGroup label="Library" note={desktopFolder && linked ? 'Local folder' : 'Google Drive'}>
      {desktopFolder && linked ? (
        <>
          <Row
            tile={<Icon name="library" size={20} />}
            label={local.name}
            hint={`${folderState} · ${albums}${counts ? ` · ${fmtBytes(counts.flac)} FLAC` : ''}`}
            dot={local.status === 'granted'}
            control={
              <>
                {!phone && (
                  <button type="button" className="sn-link-btn" onClick={() => void localFolder.unlink()}>
                    Stop using
                  </button>
                )}
                <Act onClick={() => void link()}>Change folder</Act>
              </>
            }
          />
          <Row
            label="Stream from Drive when the folder is missing"
            hint={s.driveFallback ? 'Keeps playing if the disk is unplugged' : 'Tracks not in the folder won’t play'}
            control={<Toggle label="Stream from Drive when the folder is missing" checked={s.driveFallback} onChange={(v) => settingsStore.set('driveFallback', v)} />}
          />
        </>
      ) : (
        <Row
          tile={<Icon name="cloud" size={20} />}
          label="Google Drive"
          hint={`My Drive / Pelagic${counts ? ` · ${fmtN(counts.tracks)} tracks` : ''}`}
          dot={!expired}
          control={desktopFolder ? <Act onClick={() => void link()}>Use a local folder</Act> : undefined}
        />
      )}
      <Row
        label="Check Drive for changes"
        hint={lib.refreshing ? 'Checking Drive…' : lib.syncedAt ? `Last checked ${stamp(lib.syncedAt)}` : 'Not checked yet'}
        control={
          <Act disabled={lib.refreshing || expired} onClick={checkDrive}>
            {lib.refreshing ? 'Checking…' : 'Check now'}
          </Act>
        }
        below={lib.refreshing ? <LinearProgress /> : undefined}
      />
      <Row
        label="Library health"
        hint={issues === null ? 'Looking…' : issues ? `${fmtN(issues)} to fix · covers, lyrics, genre, year, duplicates, bitrate` : 'All clear'}
        dot={issues === 0}
        control={<ValueBtn label="Review library health" onClick={() => go(href('health'))}><span className={issues ? 'sn-t-accent' : undefined}>{issues ? 'Review' : 'Open'}</span></ValueBtn>}
      />
      {!isNative && (
        <Row
          label="Export for Spotify"
          hint="CSV for TuneMyMusic · albums, artists, Liked songs and playlists"
          control={<Act disabled={!lib.data} onClick={exportSpotify}>Export CSV</Act>}
        />
      )}
      <Row
        label="Look up lyrics for new uploads"
        hint={s.fetchLyrics ? 'Songs without lyrics get them from LRCLIB after upload' : 'Only lyrics from the file tags'}
        control={<Toggle label="Look up lyrics for new uploads" checked={s.fetchLyrics} onChange={(v) => settingsStore.set('fetchLyrics', v)} />}
      />
      <Row
        label="Romanize Japanese and Korean lyrics"
        hint={s.romaji ? 'Romaji / Revised Romanization under each line · also in the lyrics panel' : 'Lyrics show as written'}
        control={<Toggle label="Romanize Japanese and Korean lyrics" checked={s.romaji} onChange={(v) => settingsStore.set('romaji', v)} />}
      />
    </SectionGroup>
  )
}

/* ── Playback ───────────────────────────────────────── */

const STREAM: SegOption<StreamQuality>[] = [
  { value: 'opus', label: 'Opus 160' },
  { value: 'original', label: 'Original' },
]

function PlaybackSection() {
  const s = useSettings()
  const local = useLocalFolder()
  const linked = !isNative && local.status !== 'none' && local.status !== 'unsupported' && local.status !== 'loading'
  const hint = s.streamQuality === 'opus' ? '~1.2 MB / min · FLAC when a song has no Opus copy' : 'FLAC as stored · ~6–30 MB / min'
  return (
    <SectionGroup label="Playback" note="From the next song">
      <Row
        label="Streaming quality"
        hint={linked ? 'From Drive · the local folder always plays FLAC' : hint}
        wide={<Segmented label="Streaming quality" value={s.streamQuality} options={STREAM} onChange={(v) => settingsStore.set('streamQuality', v)} />}
      />
    </SectionGroup>
  )
}

/* ── Devices (step 37: player sync) ─────────────────── */

function DevicesSection() {
  const s = useSettings()
  const sync = useSync()
  const [name, setName] = useState(sync.me.name)
  const available = syncStore.available()
  const online = sync.devices.filter((d) => d.online).length
  const status = !available
    ? 'Not set up yet: the Firebase web app keys are missing (config.ts)'
    : !s.syncPlayback
      ? 'Off · this device keeps its own queue'
      : sync.status === 'connecting'
        ? 'Connecting…'
        : sync.status === 'error'
          ? `Problem: ${sync.error ?? 'unknown'}`
          : online
            ? `On · ${online} other ${online === 1 ? 'device' : 'devices'} online`
            : 'On · no other device online right now'
  return (
    <SectionGroup label="Devices" note="Firebase">
      <Row
        label="Sync playback between devices"
        hint={status}
        dot={available && s.syncPlayback && sync.status === 'on' && online > 0}
        muted={!available}
        control={<Toggle label="Sync playback between devices" checked={available && s.syncPlayback} disabled={!available} onChange={(v) => settingsStore.set('syncPlayback', v)} />}
      />
      <Row
        label="This device’s name"
        hint="Shown on your other devices (Play on …)"
        below={
          <TextField
            label="Name"
            value={name}
            onChange={setName}
            inputProps={{ maxLength: 40, onBlur: () => syncStore.rename(name), onKeyDown: (e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur() }}
          />
        }
      />
    </SectionGroup>
  )
}

/* ── Cloud data (step 39) ───────────────────────────── */

const MIGRATED: CloudStoreName[] = ['history', 'recent', 'dj', 'playlists', 'concerts']

function CloudSection() {
  const cloud = useCloud()
  const history = useHistory()
  const playlists = usePlaylists()
  const toast = useToast()
  const c = useConfirm('legacy')
  const [legacy, setLegacy] = useState<LegacyFile[] | null>(null)
  const [moved, setMoved] = useState<MigrationDoc['devices'] | null>(null)
  const [busy, setBusy] = useState(false)
  const available = cloudAvailable()
  const lib = useLibrary()
  // the catalogue is copied once for every device (meta/library); here it only has to be loaded from the cloud
  const here = MIGRATED.every((st) => isMigratedHere(st)) && lib.live

  useEffect(() => {
    if (cloud.status !== 'on') return
    let live = true
    void listLegacyFiles()
      .then((f) => live && setLegacy(f))
      .catch(() => live && setLegacy(null))
    void whenCloud()
      .then((b) => b?.read<MigrationDoc>('meta/migration'))
      .then((m) => live && setMoved(m?.devices ?? null))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [cloud.status, busy])

  const waiting = history.pending + playlists.pending
  const status = !available
    ? 'Not set up yet: the Firebase web app keys are missing (config.ts)'
    : cloud.status === 'on'
      ? waiting
        ? `On · ${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting to go up`
        : 'On · up to date'
      : cloud.status === 'connecting'
        ? 'Connecting…'
        : cloud.status === 'error'
          ? `Problem: ${cloud.error ?? 'unknown'}`
          : 'Off · sign in to sync'

  const devices = moved ? Object.values(moved).sort((a, b) => a.at - b.at) : []
  const copiedBy = devices.length ? `Copied to the cloud by ${devices.map((d) => `${d.name} (${stamp(d.at)})`).join(', ')}` : null
  const names = legacy?.length
    ? (() => {
        const pl = legacy.filter((f) => f.name.startsWith('playlists/')).length
        const root = legacy.filter((f) => !f.name.startsWith('playlists/')).map((f) => f.name)
        return [...root, ...(pl ? [`${pl} playlist ${pl === 1 ? 'file' : 'files'}`] : [])].join(', ')
      })()
    : null

  const trash = async () => {
    if (!legacy?.length) return
    setBusy(true)
    try {
      const n = await trashLegacyFiles(legacy)
      const b = await whenCloud()
      await b?.update<MigrationDoc>('meta/migration', (cur) => ({ ...cur, trashedAt: Date.now() })).catch(() => undefined)
      toast.show({ icon: 'delete', text: `Moved ${n} old ${n === 1 ? 'file' : 'files'} to the Drive trash.`, meta: 'Restorable from Drive for 30 days' })
    } catch (e) {
      toast.show({ icon: 'alert', tone: 'danger', text: 'Couldn’t move the old files.', meta: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionGroup label="Cloud data" note="Firestore">
      <Row
        label="Library, playlists, history, concerts, DJ and Jump back in"
        hint={status}
        dot={available && cloud.status === 'on'}
        muted={!available}
        below={<span className="sn-t-caption sn-t-faint">Kept in the cloud and shared by your devices, as are these settings: motion, particles, texture, lyrics fetching and the New releases hour. The music files and covers stay on Drive.</span>}
      />
      <Row
        label="Old Drive copies"
        hint={
          legacy == null
            ? cloud.status === 'on'
              ? 'Checking Drive…'
              : 'Available once connected'
            : legacy.length
              ? `${names}${copiedBy ? ` · ${copiedBy}` : ''}`
              : 'None left in Drive'
        }
        control={
          legacy?.length ? (
            <Act danger disabled={busy || !here} onClick={c.ask}>
              Move to trash
            </Act>
          ) : undefined
        }
        below={
          <>
            {legacy?.length && !here ? <span className="sn-t-caption sn-t-faint">This device is still copying them to the cloud.</span> : null}
            {c.box(
              `Move ${legacy?.length ?? 0} old files to the Drive trash? Their contents are in the cloud now. Update the app on every device first, and the importer on the computer; playlist covers stay in Drive.`,
              'Move to trash',
              () => void trash(),
            )}
          </>
        }
      />
    </SectionGroup>
  )
}

/* ── Downloads (Android) ────────────────────────────── */

const DQ: SegOption<DownloadQuality>[] = [
  { value: 'opus', label: 'Opus 160' },
  { value: 'flac', label: 'Original FLAC' },
]

function DownloadsSection() {
  const dl = useDownloads()
  const { data } = useLibrary()
  const toast = useToast()
  const c = useConfirm('clear')
  const n = dl.native
  const used = n?.used ?? 0
  const whole = data ? libraryBytes(data, { quality: dl.prefs.quality, albumQuality: {} }) : 0
  const hasPins = dl.prefs.pins.length > 0
  const other = n ? Math.max(0, n.total - n.free - used) : 0
  const pct = (b: number) => (n?.total ? `${Math.min(100, (b / n.total) * 100)}%` : '0%')

  const setQuality = (q: DownloadQuality) => {
    const before = dl.prefs.quality
    if (q === before) return
    downloadsStore.setQuality(q)
    if (hasPins)
      toast.show({
        icon: 'download',
        text: q === 'flac' ? 'Downloads switch to the original FLAC.' : 'Downloads switch to Opus 160.',
        meta: 'The other copies go once these are stored',
        action: { label: 'Undo', onClick: () => downloadsStore.setQuality(before) },
      })
  }
  const clear = () => {
    const before = dl.prefs
    downloadsStore.removeAll()
    toast.show({ icon: 'x', mutedIcon: true, text: 'Removed all downloads from this phone.', meta: used ? `${fmtBytes(used)} freed` : undefined, action: { label: 'Undo', onClick: () => downloadsStore.restore(before) } })
  }

  return (
    <SectionGroup label="Downloads" note={used ? `${fmtBytes(used)} stored` : 'Nothing stored'}>
      <Row
        label="Download quality"
        hint={whole ? `Whole library ≈ ${fmtBytes(whole)}` : undefined}
        wide={<Segmented label="Download quality" value={dl.prefs.quality} options={DQ} onChange={setQuality} />}
      />
      <Row
        label="Download on Wi-Fi only"
        control={<Toggle label="Download on Wi-Fi only" checked={dl.prefs.wifiOnly} onChange={(v) => downloadsStore.setWifiOnly(v)} />}
      />
      <Row
        label="Storage"
        control={
          <Act danger disabled={!hasPins && !used} onClick={c.ask}>
            Clear downloads
          </Act>
        }
        below={
          <>
            {n && (
              <div className="sn-set-store">
                <div className="sn-storebar">
                  <span className="me" style={{ width: pct(used) }} />
                  <span className="other" style={{ width: pct(other) }} />
                </div>
                <div className="sn-t-caption sn-t-faint">
                  <span>Material Music {used ? fmtBytes(used) : '0 MB'}</span>
                  <span>{fmtBytes(n.free)} FREE</span>
                </div>
              </div>
            )}
            {c.box(`Remove ${used ? fmtBytes(used) : 'all'} of downloads from this phone? Your library stays on Drive.`, 'Remove', clear)}
          </>
        }
      />
      <Row
        label="Downloaded music"
        control={<ValueBtn onClick={() => go(href('downloads'))}>Manage</ValueBtn>}
      />
    </SectionGroup>
  )
}

/* ── New Releases ───────────────────────────────────── */

const SWEEP: SegOption<string>[] = [
  { value: '6', label: '06:00' },
  { value: '12', label: '12:00' },
  { value: '22', label: '22:00' },
]

function ReleasesSection() {
  const s = useSettings()
  const rs = useReleases()
  const { data } = useLibrary()
  const followed = useMemo(() => (data ? sweepTargets(data, rs.doc) : []), [data, rs.doc])
  const muted = followed.filter((t) => rs.doc.muted[t.artistId]?.[0]).length
  const next = new Date(nextSweepAt())
  const nextLabel = rs.sweeping ? 'Sweeping now' : `Next · ${next.getDate()} ${MON[next.getMonth()]} ${clock(next)}`
  return (
    <SectionGroup label="New releases" note="MusicBrainz">
      <Row
        label="Daily sonar sweep"
        hint={nextLabel}
        wide={<Segmented label="Daily sonar sweep" value={String(s.sweepHour)} options={SWEEP} onChange={(v) => settingsStore.set('sweepHour', Number(v))} />}
      />
      <Row
        label="Hide reissues and deluxe editions"
        control={<Toggle label="Hide reissues and deluxe editions" checked={rs.doc.hideReissues[0]} onChange={(v) => releasesStore.setHideReissues(v)} />}
      />
      <Row
        label="Followed artists"
        control={<ValueBtn onClick={() => go(`${href('new')}?artists`)}>{`${fmtN(followed.length)} · ${muted ? `${fmtN(muted)} muted` : 'none muted'}`}</ValueBtn>}
      />
    </SectionGroup>
  )
}

/* ── Concerts ───────────────────────────────────────── */

const RADIUS_OPTS: SegOption<string>[] = RADII.map((r) => ({ value: String(r), label: `${r} km` }))

function ConcertsSection() {
  const st = useConcerts()
  const rs = useReleases()
  const { data } = useLibrary()
  const toast = useToast()
  const home = st.doc.home[0]
  const radius = st.doc.radius[0]
  const [editing, setEditing] = useState(() => /[?&]city\b/.test(window.location.hash))
  const upcoming = useMemo(() => (data && home ? nearbyShows(buildShows(data, st, st.doc, rs.doc, st.doc.seenAt[0]), radius).length : 0), [data, st, rs.doc, home, radius])
  const updated = lastUpdated(st)
  return (
    <>
      <SectionGroup label="Concerts" note="Ticketmaster · checked daily">
        <Row
          label="Home city"
          hint="Used for Concerts near you. No GPS."
          control={
            <ValueBtn open={editing} label="Change home city" onClick={() => setEditing((v) => !v)}>
              {home ? cityLabel(home) : 'Not set'}
            </ValueBtn>
          }
          below={
            editing ? (
              <div className="sn-set-city">
                <CitySearch
                  value={home}
                  autoFocus
                  onPick={(c) => {
                    concertsStore.setHome(c)
                    setEditing(false)
                    toast.show({ icon: 'concerts', text: `Showing concerts near ${c.name} · ${radius} km` })
                  }}
                />
              </div>
            ) : undefined
          }
        />
        <Row label="Radius" hint={radiusHint(radius)} wide={<Segmented label="Radius" value={String(radius)} options={RADIUS_OPTS} onChange={(v) => concertsStore.setRadius(Number(v) as Radius)} />} />
        <Row
          label="Concerts near you"
          hint={st.sweeping ? `Checking now · ${st.sweeping.done} of ${st.sweeping.total} artists` : updated ? `Last checked ${updatedLabel(updated)}` : home ? 'Not checked yet' : 'Set a home city first'}
          control={<ValueBtn onClick={() => go(href('concerts'))}>{home ? `${upcoming} upcoming` : 'Open'}</ValueBtn>}
        />
      </SectionGroup>
    </>
  )
}

/* ── DJ ─────────────────────────────────────────────── */

function DjSection() {
  const { doc } = useDj()
  const toast = useToast()
  const c = useConfirm('djReset')
  const [typesOpen, setTypesOpen] = useState(false)
  const p = doc.prefs
  const learned = djLearned()
  const has = learned.more.length + learned.less.length > 0
  const learnedHint = has
    ? [learned.more.length ? `More · ${learned.more.join(', ')}` : '', learned.less.length ? `Less · ${learned.less.join(', ')}` : ''].filter(Boolean).join(' · ')
    : 'Nothing yet'
  const toggleType = (t: DjType) => {
    const on = p.types.includes(t)
    if (on && p.types.length === 1) return
    djStore.setPref('types', on ? p.types.filter((x) => x !== t) : DJ_TYPES.filter((x) => x === t || p.types.includes(x)))
  }
  const typesValue = p.types.length === DJ_TYPES.length ? 'All four' : p.types.map((t) => TYPE_LABEL[t]).join(', ')
  return (
    <SectionGroup label="DJ" note="Sessions and voice">
      <Row
        label="Voice intros"
        hint={p.voice ? 'Male English voice before each session' : 'Intros appear as text for 5 seconds'}
        control={<Toggle label="Voice intros" checked={p.voice} onChange={(v) => djStore.setPref('voice', v)} />}
      />
      <Row
        label="Voice volume"
        hint="Relative to the music"
        wide={
          <SliderCtl
            label="Voice volume"
            value={p.voice ? p.voiceVolume : 0}
            shown={p.voice ? `${Math.round(p.voiceVolume * 100)}%` : 'OFF'}
            disabled={!p.voice}
            step={0.05}
            onChange={(v) => p.voice && djStore.setPref('voiceVolume', Math.round(v * 100) / 100)}
          />
        }
      />
      <Row
        label="Session types"
        hint="What Start DJ mixes"
        control={
          <ValueBtn open={typesOpen} label={`Session types: ${typesValue}`} onClick={() => setTypesOpen((o) => !o)}>
            {typesValue}
          </ValueBtn>
        }
        below={
          typesOpen ? (
            <div className="sn-chips" role="group" aria-label="Session types">
              {DJ_TYPES.map((t) => {
                const on = p.types.includes(t)
                return (
                  <Chip key={t} selected={on} disabled={on && p.types.length === 1} onClick={() => toggleType(t)}>
                    {TYPE_LABEL[t]}
                  </Chip>
                )
              })}
            </div>
          ) : undefined
        }
      />
      {isNative && (
        <Row
          label="Only downloaded songs on mobile data"
          hint="Offline always uses downloaded songs"
          control={<Toggle label="Only downloaded songs on mobile data" checked={p.dataSaver} onChange={(v) => djStore.setPref('dataSaver', v)} />}
        />
      )}
      <Row
        label="What the DJ has learned"
        hint={learnedHint}
        control={
          <Act danger disabled={!has} onClick={c.ask}>
            Reset
          </Act>
        }
        below={c.box('Forget what the DJ has learned? Sessions go back to an even mix.', 'Reset', () => {
          djStore.resetLearned()
          toast.show({ icon: 'dj', tone: 'dj', text: 'The DJ starts learning again from now.' })
        })}
      />
    </SectionGroup>
  )
}

/* ── Atmosphere ─────────────────────────────────────── */

const MOTION: SegOption<MotionSetting>[] = [
  { value: 'system', label: 'Follow system' },
  { value: 'full', label: 'Full' },
  { value: 'reduced', label: 'Reduced' },
]
const PARTICLES: SegOption<ParticleSetting>[] = [
  { value: 'off', label: 'Off' },
  { value: 'few', label: 'Few' },
  { value: 'default', label: 'Default' },
  { value: 'more', label: 'More' },
]

function AtmosphereSection() {
  const s = useSettings()
  const sysReduced = useSystemReducedMotion()
  return (
    <SectionGroup label="Atmosphere" note="This page changes live">
      <Row
        label="Motion"
        hint={s.motion === 'system' ? (sysReduced ? 'System asks for reduced motion' : 'System allows motion') : undefined}
        wide={<Segmented label="Motion" value={s.motion} options={MOTION} onChange={(v) => settingsStore.set('motion', v)} />}
      />
      <Row
        label="Drifting particles"
        hint="Marine snow · fades out with reduced motion"
        wide={<Segmented label="Drifting particles" value={s.particles} options={PARTICLES} onChange={(v) => settingsStore.set('particles', v)} />}
      />
      <Row
        label="Stone, grain and contour texture"
        control={<Toggle label="Stone, grain and contour texture" checked={s.texture} onChange={(v) => settingsStore.set('texture', v)} />}
      />
    </SectionGroup>
  )
}

/* ── About ──────────────────────────────────────────── */

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['/  or  Ctrl K', 'Search the library'],
  ['Esc', 'Close the player or the queue'],
  ['Alt ↑ / ↓', 'Move a song in the queue'],
  ['Delete', 'Remove a song from the queue'],
]

function AboutSection() {
  const { phone } = useContext(SettingsCtx)
  const pwa = usePwa()
  const apk = useNativeUpdates()
  const [keys, setKeys] = useState(false)
  const version = isNative ? `${apk.current?.versionName ?? 'Android'} · ${APP_VERSION}` : `${APP_VERSION}${pwa.installed ? ' · App' : ''}`
  return (
    <SectionGroup label="About">
      <Row
        label="Version"
        hint={pwa.updateReady ? 'A new version is ready' : apk.available ? `Material Music ${apk.available.versionName} is available` : undefined}
        dot={pwa.updateReady || !!apk.available}
        control={
          pwa.updateReady ? (
            <Act onClick={() => appUpdate.apply()}>Reload</Act>
          ) : apk.available ? (
            <Act onClick={() => nativeUpdates.install()}>Install</Act>
          ) : (
            <ValueBtn>{version}</ValueBtn>
          )
        }
      />
      {pwa.canInstall && !pwa.installed && !isNative && (
        <Row
          label="Install Material Music as an app"
          hint="Opens in its own window"
          control={<Act onClick={() => void appUpdate.install()}>Install</Act>}
        />
      )}
      {!phone && (
        <Row
          label="Keyboard shortcuts"
          control={
            <ValueBtn open={keys} label="Keyboard shortcuts" onClick={() => setKeys((k) => !k)}>
              {keys ? 'Hide' : 'Show'}
            </ValueBtn>
          }
          below={
            keys ? (
              <dl className="sn-facts-rows">
                {SHORTCUTS.map(([k, what]) => (
                  <div key={k} className="sn-set-key">
                    <dt>{k}</dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            ) : undefined
          }
        />
      )}
      <Row label="Catalogue data" hint="MusicBrainz · Cover Art Archive · Deezer artist photos" />
    </SectionGroup>
  )
}
