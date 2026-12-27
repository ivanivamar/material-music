/** Settings. Everything saves as you change it. Rows are data: the search reads them and the page draws them. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '../components/ui'
import type { DjType } from '../dj/engine'
import { APP_VERSION, appUpdate, usePwa } from '../lib/pwa'
import { localFolder, useLocalFolder } from '../lib/localFolder'
import { isNative } from '../native/bridge'
import { nativeUpdates, useNativeUpdates } from '../native/updates'
import { go, href } from '../shell/routes'
import { checkDrive } from '../state/checkDrive'
import { buildShows } from '../state/concertViews'
import { RADII, concertsStore, useConcerts } from '../state/concerts'
import { djLearned, djStore, useDj } from '../state/dj'
import { downloadsStore, useDownloads } from '../state/downloads'
import { ISSUE_KINDS, issueCount, useHealth } from '../state/health'
import { useHistory } from '../state/history'
import { useLibrary } from '../state/library'
import { useMotion } from '../state/motion'
import { usePlaylists } from '../state/playlists'
import { releasesStore, sweepTargets, useReleases } from '../state/releases'
import { fold } from '../state/search'
import { sessionStore, useSession } from '../state/session'
import { settingsStore, useSettings } from '../state/settings'
import { downloadSpotifyCsv } from '../state/spotifyExport'
import { useIsPhone } from '../state/viewport'
import { fmtBytes } from '../state/views'
import { cloudAvailable, isMigratedHere, useCloud, whenCloud, type CloudStoreName, type MigrationDoc } from '../sync/cloud'
import { listLegacyFiles, trashLegacyFiles, type LegacyFile } from '../sync/legacyDrive'
import { syncStore, useSync } from '../sync/playerSync'
import { MIXED, toggleType } from './djPick'
import { PillField } from './Field'
import { Chip, Group, Ib, Range, Sw, Sym, cx, sx } from './kit'
import { albumsN, atText, songsN } from './rows'
import { Where } from './Where'

/* ── A row ──────────────────────────────────────────── */

interface Row {
  id: string
  title: string
  text?: string
  /** more words the search finds it by */
  find?: string
  /** the whole row is a switch */
  on?: boolean
  /** the whole row opens something: `value` before the arrow */
  onClick?: () => void
  value?: string
  /** what a press unfolds under it */
  more?: { name: string; key?: string; is?: string }[]
  /** a button at the end; `ask`: it first asks this, with the button that says yes */
  button?: string
  busy?: boolean
  off?: boolean
  ask?: { text: string; yes: string }
  avatar?: ReactNode
  /** any other control at the end */
  control?: ReactNode
  /** its control needs the whole width on the phone */
  wide?: boolean
  multi?: boolean
}
interface Section {
  id: string
  title: string
  icon: string
  rows: (Row | false | null | undefined)[]
}

function RowView({ r, open, setOpen }: { r: Row; open: string; setOpen: (id: string) => void }) {
  const text = (
    <span className="stx">
      <span>{r.title}</span>
      {r.text && <small>{r.text}</small>}
    </span>
  )
  const out = open === r.id
  const press = r.ask || r.more ? () => setOpen(out ? '' : r.id) : r.onClick
  if (r.on !== undefined)
    return (
      <div className="sro">
        <button type="button" className="srb" role="switch" aria-checked={r.on} disabled={r.off} onClick={r.onClick}>
          {text}
          <Sw />
        </button>
      </div>
    )
  if (!r.button && !r.control && !r.avatar && press)
    return (
      <div className={cx('sro', r.more && out && 'open')}>
        <button type="button" className="srb" aria-expanded={r.more ? out : undefined} onClick={press}>
          {text}
          {r.value && <span className="srv">{r.value}</span>}
          {r.more ? (
            <span className="srx">
              <Sym name="expand_more" />
            </span>
          ) : (
            <Sym name="chevron_right" />
          )}
        </button>
        {r.more && out && (
          <dl className="sls">
            {r.more.map((x) => (
              <div key={x.name}>
                <dt>{x.name}</dt>
                <dd>{x.key ? <kbd>{x.key}</kbd> : x.is}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    )
  return (
    <div className={cx('sro', r.wide && 'wide', r.multi && 'multi')}>
      <div className="srb">
        {r.avatar}
        {text}
        {r.control}
        {r.button && (
          <Chip onClick={press} disabled={r.off || r.busy} aria-busy={r.busy || undefined}>
            {r.button}
          </Chip>
        )}
      </div>
      {r.ask && out && (
        <div className="sak" role="alertdialog" aria-label={r.title}>
          <p>{r.ask.text}</p>
          <div>
            <Chip onClick={() => setOpen('')}>Cancel</Chip>
            <Chip className="bad" onClick={() => (setOpen(''), r.onClick?.())}>
              {r.ask.yes}
            </Chip>
          </div>
        </div>
      )}
    </div>
  )
}

/* ── The page ───────────────────────────────────────── */

const wantsCity = () => /[?&]city\b/.test(window.location.hash)

export function Settings() {
  const phone = useIsPhone()
  const motion = useMotion()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState('')
  const [where, setWhere] = useState(wantsCity)
  const all = useSections(() => setWhere(true))
  const { data } = useLibrary()

  const w = fold(q.trim())
  const secs = all
    .map((s) => ({ ...s, rows: s.rows.filter((r): r is Row => !!r).filter((r) => !w || fold(s.title).includes(w) || fold(`${r.title} ${r.text ?? ''} ${r.find ?? ''}`).includes(w)) }))
    .filter((s) => s.rows.length)

  // the section list follows the page
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState('')
  const jumping = useRef(0)
  const names = secs.map((s) => s.id).join()
  useEffect(() => {
    const main = document.getElementById('main')
    if (phone || !main) return
    const look = () => {
      if (Date.now() < jumping.current) return
      const top = main.getBoundingClientRect().top
      const list = [...(box.current?.querySelectorAll<HTMLElement>('[data-sec]') ?? [])]
      const end = main.scrollTop > 0 && main.scrollTop + main.clientHeight > main.scrollHeight - 8
      setAt((end ? list.at(-1) : (list.filter((x) => x.getBoundingClientRect().top - top < 170).pop() ?? list[0]))?.dataset.sec ?? '')
    }
    look()
    main.addEventListener('scroll', look, { passive: true })
    return () => main.removeEventListener('scroll', look)
  }, [phone, names])
  const jump = (id: string, smooth = motion) => {
    const main = document.getElementById('main')
    const el = box.current?.querySelector(`[data-sec="${id}"]`)
    if (!main || !el) return
    jumping.current = Date.now() + 700
    setAt(id)
    main.scrollTo({ top: main.scrollTop + el.getBoundingClientRect().top - main.getBoundingClientRect().top - 100, behavior: smooth ? 'smooth' : 'auto' })
  }
  // #/settings?city: straight to the city
  useEffect(() => {
    if (!wantsCity()) return
    const t = window.setTimeout(() => jump('gig', false), 60)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const find = (
    <label className="pill sfi">
      <Sym name="search" size={22} />
      <span className="vh">Find a setting</span>
      <input
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(''))}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !q) return
          e.preventDefault()
          e.stopPropagation()
          setQ('')
        }}
        placeholder="Find a setting"
        autoComplete="off"
      />
      {q && <Ib label="Clear" icon="close" onClick={() => setQ('')} />}
    </label>
  )
  const list = (
    <>
      {secs.map((s) => (
        <section className="ssc" key={s.id} data-sec={s.id}>
          <h2>{s.title}</h2>
          <div className="sgr">
            {s.rows.map((r) => (
              <RowView key={r.id} r={r} open={open} setOpen={setOpen} />
            ))}
          </div>
        </section>
      ))}
      {!secs.length && (
        <div className="gem_">
          <h2>No setting with that name</h2>
          <div>
            <Chip lead onClick={() => setQ('')}>
              Show all settings
            </Chip>
          </div>
        </div>
      )}
    </>
  )
  const city = where && data && <City onClose={() => setWhere(false)} />
  if (phone)
    return (
      <div className="ppg" ref={box}>
        <header className="phd">
          <div>
            <h1>Settings</h1>
            <p>Everything saves as you change it</p>
          </div>
        </header>
        {find}
        {list}
        {city}
      </div>
    )
  const cur = secs.some((s) => s.id === at) ? at : secs[0]?.id
  return (
    <div className="stream" style={{ paddingTop: 28 }}>
      <h1 style={sx('margin: 0; font-size: 48px; line-height: 1.15; font-weight: 400; letter-spacing: -.02em')}>Settings</h1>
      <p style={sx('margin: 10px 0 0; color: var(--q); font-size: 18px')}>Everything saves as you change it</p>
      <div className="sla">
        <nav className="snv" aria-label="Sections">
          {find}
          {secs.map((s) => (
            <button key={s.id} type="button" className={cx('nv', s.id === cur && 'on')} aria-current={s.id === cur || undefined} onClick={() => jump(s.id)}>
              <Sym name={s.icon} size={22} />
              {s.title}
            </button>
          ))}
        </nav>
        <div className="sco" ref={box}>
          {list}
        </div>
      </div>
      {city}
    </div>
  )
}

/** The Where popup of Concerts, over this page. */
function City({ onClose }: { onClose: () => void }) {
  const st = useConcerts()
  const rs = useReleases()
  const c = useLibrary().data!
  const shows = useMemo(() => buildShows(c, st, st.doc, rs.doc, st.doc.seenAt[0]).all, [c, st, rs.doc])
  return <Where scrim home={st.doc.home[0]} radius={st.doc.radius[0]} shows={shows} onClose={onClose} />
}

/* ── What is on it ──────────────────────────────────── */

const and = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : (a[0] ?? ''))
const n = (x: number) => x.toLocaleString('en-US')
const MOVED: CloudStoreName[] = ['history', 'recent', 'dj', 'playlists', 'concerts']
const DEVICE = isNative ? 'phone' : 'computer'

function useSections(openCity: () => void): Section[] {
  const toast = useToast()
  const s = useSettings()
  const set = settingsStore.set
  const { account, status } = useSession()
  const lib = useLibrary()
  const c = lib.data
  const local = useLocalFolder()
  const health = useHealth()
  const history = useHistory()
  const playlists = usePlaylists()
  const dl = useDownloads()
  const sync = useSync()
  const cloud = useCloud()
  const rs = useReleases()
  const gigs = useConcerts()
  const dj = useDj().doc.prefs
  const pwa = usePwa()
  const apk = useNativeUpdates()
  const old = useOldCopies()
  const [name, setName] = useState(sync.me.name)
  const [looking, setLooking] = useState<'' | 'now' | 'none' | 'found' | 'failed'>('')

  const expired = status === 'expired'
  const flac = useMemo(() => (c ? Object.values(c.tracks).reduce((a, t) => a + (t.flac?.size ?? 0), 0) : 0), [c])
  const followed = useMemo(() => (c ? sweepTargets(c, rs.doc) : []), [c, rs.doc])
  const songs = c ? songsN(Object.keys(c.tracks).length) : ''

  /* Library */
  const canFolder = !isNative && localFolder.supported
  const linked = canFolder && local.status !== 'none' && local.status !== 'loading' && local.status !== 'unsupported'
  const pickFolder = async () => {
    if (!c) return
    try {
      const r = await localFolder.link(c)
      if (r) toast.show({ icon: 'check', text: `Your music now plays from ${r.name}` })
    } catch (e) {
      toast.show({ icon: 'alert', tone: 'danger', text: (e as Error).message, duration: 8000 })
    }
  }
  const folderText = `${local.name}, ${local.status === 'prompt' ? 'asks for access when you play' : local.status === 'denied' ? 'access was denied. Press This computer to choose it again' : `connected. ${c ? `${albumsN(Object.keys(c.albums).length)}, ${fmtBytes(flac)}` : ''}`}`
  const driveText = expired ? 'Google Drive. Sign in again to reach it' : `Google Drive, connected. ${songs}`
  const issues = health ? ISSUE_KINDS.reduce((a, k) => a + issueCount(health)[k], 0) : null

  /* Downloads */
  const phone = dl.native
  const used = phone?.used ?? 0
  const pins = dl.prefs.pins
  const pinned = (k: string) => pins.filter((p) => p.kind === k).length
  const has = pins.length > 0 || used > 0
  const share = (b: number) => (phone?.total ? `${Math.min(100, (b / phone.total) * 100)}%` : '0%')
  const rest = phone ? Math.max(0, phone.total - phone.free - used) : 0
  const stored = [pinned('album') ? albumsN(pinned('album')) : '', pinned('playlist') ? `${n(pinned('playlist'))} ${pinned('playlist') === 1 ? 'playlist' : 'playlists'}` : ''].filter(Boolean)
  const holds = stored.length ? and(stored) : 'all downloads'

  /* Devices, cloud */
  const canSync = syncStore.available()
  const others = sync.devices.filter((d) => d.online).length
  const syncText = !canSync ? 'Not set up: the Firebase keys are missing' : s.syncPlayback && sync.status === 'error' ? `It isn’t working right now: ${sync.error ?? 'unknown error'}` : s.syncPlayback && others ? `Pick up the same song and queue on your other devices. ${n(others)} online now` : 'Pick up the same song and queue on your other devices'
  const waiting = history.pending + playlists.pending
  const inSync = cloudAvailable() && cloud.status === 'on' && !waiting
  const cloudText = !cloudAvailable() ? 'Not set up: the Firebase keys are missing' : cloud.status === 'on' ? (waiting ? `${n(waiting)} ${waiting === 1 ? 'change' : 'changes'} waiting to be saved` : 'In sync') : cloud.status === 'connecting' ? 'Connecting…' : cloud.status === 'error' ? `It isn’t working right now: ${cloud.error ?? 'unknown error'}` : 'Off until you sign in'

  /* DJ */
  const vol = Math.round(Math.max(0.1, Math.min(1, dj.voiceVolume)) * 100)
  const learned = djLearned()
  const knows = learned.more.length + learned.less.length > 0
  const learnedText = [learned.more.length ? `Plays more ${and(learned.more)}` : '', learned.less.length ? `Plays less ${and(learned.less)}` : ''].filter(Boolean).join('. ')

  /* About */
  const day = new Date(APP_VERSION.slice(0, 10))
  const version = Number.isNaN(day.getTime()) ? APP_VERSION : `Version of ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
  const ready = isNative ? !!apk.available : pwa.updateReady
  const look = async () => {
    setLooking('now')
    try {
      const found = navigator.onLine ? !!(await (isNative ? nativeUpdates.check() : appUpdate.check())) : null
      setLooking(found === null ? 'failed' : found ? 'found' : 'none')
    } catch {
      setLooking('failed')
    }
  }
  const versionText = ready ? (isNative ? `${apk.available!.versionName} is ready to install` : 'A new version is ready') : { '': version, now: 'Looking for a newer version…', none: 'You have the latest version', found: 'Getting the new version…', failed: 'Couldn’t look for a newer version. Check your connection' }[looking]

  return [
    {
      id: 'acc',
      title: 'Account',
      icon: 'person',
      rows: [
        {
          id: 'who',
          title: account?.name || account?.email || 'Signed in',
          text: expired ? 'Your sign-in has ended' : account?.name ? `Signed in with Google, ${account.email}` : 'Signed in with Google',
          find: 'google user profile switch',
          avatar: (
            <span className="sav" aria-hidden="true">
              {account?.photo ? <img src={account.photo} alt="" referrerPolicy="no-referrer" /> : [...(account?.name || account?.email || '?')][0].toUpperCase()}
            </span>
          ),
          button: expired ? 'Sign in again' : 'Switch account',
          onClick: () => void sessionStore.signIn(expired ? undefined : { switchAccount: true }),
        },
        { id: 'out', title: 'Sign out', text: 'Your music stays in your Drive', find: 'log out leave', button: 'Sign out', ask: { text: `Sign out on this ${DEVICE}? The music stops here, and your library stays in your Drive.`, yes: 'Sign out' }, onClick: () => sessionStore.signOut() },
      ],
    },
    {
      id: 'lib',
      title: 'Library',
      icon: 'library_music',
      rows: [
        {
          id: 'src',
          title: 'Music source',
          text: linked ? folderText : driveText,
          find: 'folder local files drive this computer',
          control: canFolder ? (
            <Group
              look="sch"
              label="Music source"
              value={linked ? 'dir' : 'drv'}
              options={[
                { value: 'dir', label: 'This computer' },
                { value: 'drv', label: 'Google Drive' },
              ]}
              onChange={(v) => void (v === 'dir' ? pickFolder() : linked && localFolder.unlink())}
            />
          ) : null,
        },
        linked && { id: 'fall', title: 'Use Drive when the folder is missing', text: 'For example, when the disk isn’t plugged in', find: 'fallback stream', on: s.driveFallback, onClick: () => set('driveFallback', !s.driveFallback) },
        { id: 'chk', title: 'Check Drive for changes', text: lib.refreshing ? 'Checking…' : lib.syncedAt ? `Checked ${atText(lib.syncedAt)}` : 'Not checked yet', find: 'refresh sync new files', button: 'Check now', busy: lib.refreshing, off: expired, onClick: checkDrive },
        { id: 'health', title: 'Library health', text: 'Covers, lyrics, genres, years, duplicates and low quality', find: 'missing tags', value: issues === null ? 'Looking' : issues ? `${n(issues)} to fix` : 'All clear', onClick: () => go(href('health')) },
        { id: 'lyr', title: 'Look up lyrics for new uploads', text: 'From LRCLIB, as they’re added', find: 'synced', on: s.fetchLyrics, onClick: () => set('fetchLyrics', !s.fetchLyrics) },
        { id: 'rom', title: 'Show romanised lyrics', text: 'A second line under Japanese and Korean lyrics', find: 'romaji romanize', on: s.romaji, onClick: () => set('romaji', !s.romaji) },
        !isNative && {
          id: 'spot',
          title: 'Export for Spotify',
          text: 'A list of your songs and playlists to import there',
          find: 'save file csv tunemymusic',
          button: 'Export',
          off: !c,
          onClick: () => {
            downloadSpotifyCsv(c!, playlists.list)
            toast.show({ icon: 'download', text: 'The list is in your Downloads folder. Upload it at tunemymusic.com and choose Spotify', duration: 8000 })
          },
        },
      ],
    },
    {
      id: 'play',
      title: 'Playback',
      icon: 'play_circle',
      rows: [
        {
          id: 'q',
          title: 'Streaming quality',
          text: (s.streamQuality === 'opus' ? 'About 5 MB a song. Good for mobile data' : 'The FLAC as it is, up to Hi-Res. About 35 MB a song') + (linked ? '. Songs in your folder always play in full quality' : ''),
          find: 'flac hi-res lossless opus data',
          control: (
            <Group
              look="sch"
              label="Streaming quality"
              value={s.streamQuality}
              options={[
                { value: 'opus', label: 'Opus 160' },
                { value: 'original', label: 'Original' },
              ]}
              onChange={(v) => v !== s.streamQuality && (set('streamQuality', v), toast.show({ text: 'From the next song' }))}
            />
          ),
        },
      ],
    },
    ...(isNative
      ? [
          {
            id: 'down',
            title: 'Downloads',
            icon: 'download',
            rows: [
              {
                id: 'dq',
                title: 'Download quality',
                text: dl.prefs.quality === 'opus' ? 'About 5 MB a song' : 'About 35 MB a song',
                find: 'flac opus offline',
                control: (
                  <Group
                    look="sch"
                    label="Download quality"
                    value={dl.prefs.quality}
                    options={[
                      { value: 'opus', label: 'Opus 160' },
                      { value: 'flac', label: 'Original' },
                    ]}
                    onChange={(v) => {
                      const was = dl.prefs.quality
                      if (v === was) return
                      downloadsStore.setQuality(v)
                      if (pins.length) toast.show({ text: 'Your downloads are changed to this quality', action: { label: 'Undo', onClick: () => downloadsStore.setQuality(was) } })
                    }}
                  />
                ),
              },
              { id: 'wifi', title: 'Download on Wi-Fi only', text: 'Waits for Wi-Fi when you’re on mobile data', find: 'offline', on: dl.prefs.wifiOnly, onClick: () => downloadsStore.setWifiOnly(!dl.prefs.wifiOnly) },
              phone && {
                id: 'room',
                title: 'Storage',
                find: 'space free offline',
                wide: true,
                control: (
                  <span className="sba">
                    <span className="sbr" aria-hidden="true">
                      <i style={{ width: share(used) }} />
                      <b style={{ width: share(rest) }} />
                    </span>
                    <span className="sbl">
                      <span>
                        <i />
                        Material Music<small>{used ? fmtBytes(used) : 'Nothing'}</small>
                      </span>
                      <span>
                        <b />
                        Other apps<small>{fmtBytes(rest)}</small>
                      </span>
                      <span>
                        <u />
                        Free<small>{fmtBytes(phone.free)}</small>
                      </span>
                    </span>
                  </span>
                ),
              },
              { id: 'man', title: 'Manage downloads', text: stored.length ? `${and(stored)} on this phone` : used ? `${fmtBytes(used)} on this phone` : 'Nothing on this phone', find: 'offline', onClick: () => go(href('downloads')) },
              has && {
                id: 'clr',
                title: 'Clear downloads',
                text: `${used ? `Frees ${fmtBytes(used)}. ` : ''}The music stays in your Drive`,
                find: 'delete remove offline',
                button: 'Clear',
                ask: { text: `Remove ${holds} from this phone? You won’t be able to play them offline.`, yes: 'Clear downloads' },
                onClick: () => {
                  const before = dl.prefs
                  downloadsStore.removeAll()
                  toast.show({ text: 'Downloads cleared', action: { label: 'Undo', onClick: () => downloadsStore.restore(before) } })
                },
              },
            ],
          } satisfies Section,
        ]
      : []),
    {
      id: 'dev',
      title: 'Devices',
      icon: 'devices',
      rows: [
        { id: 'sync', title: 'Sync playback', text: syncText, find: 'continue queue handoff', on: canSync && s.syncPlayback, off: !canSync, onClick: () => set('syncPlayback', !s.syncPlayback) },
        {
          id: 'name',
          title: 'This device’s name',
          text: 'Shown on your other devices',
          find: 'rename',
          control: (
            <PillField
              label="This device’s name"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={() => {
                if (name.trim()) syncStore.rename(name.trim())
                setName(syncStore.get().me.name)
              }}
            />
          ),
        },
      ],
    },
    {
      id: 'cloud',
      title: 'Cloud data',
      icon: 'cloud',
      rows: [
        {
          id: 'state',
          title: 'Playlists, likes and history',
          text: cloudText,
          find: 'status backup firestore sync',
          control: inSync && (
            <span className="sok">
              <Sym name="check_circle-fill" size={26} />
            </span>
          ),
        },
        {
          id: 'old',
          title: 'Old copies in Drive',
          text: old.text,
          find: 'backup space',
          ...(old.list?.length && old.safe
            ? { button: 'Delete', busy: old.busy, ask: { text: `Delete the ${n(old.list.length)} old ${old.list.length === 1 ? 'file' : 'files'}? Update Material Music on your other devices first. They stay in your Drive’s trash for 30 days.`, yes: 'Delete copies' }, onClick: () => void old.remove() }
            : null),
        },
      ],
    },
    {
      id: 'rel',
      title: 'New releases',
      icon: 'album',
      rows: [
        {
          id: 'at',
          title: 'Check for new music at',
          text: 'Every day, for the artists you follow',
          find: 'time hour sweep',
          wide: true,
          control: (
            <Group
              look="sch"
              label="Check for new music at"
              value={s.sweepHour}
              options={[
                { value: 6, label: '06:00' },
                { value: 12, label: '12:00' },
                { value: 22, label: '22:00' },
              ]}
              onChange={(v) => set('sweepHour', v)}
            />
          ),
        },
        { id: 'deluxe', title: 'Hide reissues and deluxe editions', find: 'remaster', on: rs.doc.hideReissues[0], onClick: () => releasesStore.setHideReissues(!rs.doc.hideReissues[0]) },
        { id: 'fol', title: 'Followed artists', text: `${n(followed.length)} followed, ${n(followed.filter((t) => rs.doc.muted[t.artistId]?.[0]).length)} muted`, find: 'mute unfollow', onClick: () => go(`${href('new')}?artists`) },
      ],
    },
    {
      id: 'gig',
      title: 'Concerts',
      icon: 'confirmation_number',
      rows: [
        { id: 'city', title: 'Home city', text: 'Shows near here appear in Concerts', find: 'location where place', value: gigs.doc.home[0]?.name ?? 'Choose', onClick: openCity },
        { id: 'far', title: 'How far', find: 'radius distance km', wide: true, control: <Group look="sch" label="How far" value={gigs.doc.radius[0]} options={RADII.map((r) => ({ value: r, label: `${r} km` }))} onChange={(r) => concertsStore.setRadius(r)} /> },
        { id: 'shows', title: 'Upcoming shows', text: 'By the artists in your library', find: 'tickets dates', onClick: () => go(href('concerts')) },
      ],
    },
    {
      id: 'dj',
      title: 'DJ',
      icon: 'graphic_eq',
      rows: [
        { id: 'voice', title: 'Talks between songs', find: 'voice intros speak', on: dj.voice, onClick: () => djStore.setPref('voice', !dj.voice) },
        dj.voice && {
          id: 'vol',
          title: 'Voice volume',
          text: `${vol}%`,
          find: 'loud',
          control: (
            <span className="djv ssl">
              <Range label="Voice volume" min={10} value={vol} onChange={(v) => djStore.setPref('voiceVolume', v / 100)} />
            </span>
          ),
        },
        {
          id: 'mix',
          title: 'Anything can include',
          text: 'When you start the DJ without choosing',
          find: 'session types never played forgotten new arrivals',
          wide: true,
          multi: true,
          control: <Group look="sch" label="Anything can include" value={dj.types as DjType[]} options={MIXED.map(([value, , label]) => ({ value: value as DjType, label }))} onChange={toggleType} />,
        },
        isNative && { id: 'only', title: 'Only downloaded songs on mobile data', text: 'The DJ picks from what’s on this phone', find: 'offline', on: dj.dataSaver, onClick: () => djStore.setPref('dataSaver', !dj.dataSaver) },
        knows
          ? {
              id: 'know',
              title: 'What it has learned',
              text: learnedText,
              find: 'taste reset',
              button: 'Forget it',
              ask: { text: 'The DJ goes back to knowing nothing about your taste.', yes: 'Forget it' },
              onClick: () => {
                djStore.resetLearned()
                toast.show({ text: 'The DJ starts from zero' })
              },
            }
          : { id: 'know', title: 'What it has learned', text: 'Nothing yet. It learns from the sessions you finish and the ones you skip', find: 'taste reset' },
      ],
    },
    {
      id: 'look',
      title: 'Appearance',
      icon: 'palette',
      rows: [
        {
          id: 'theme',
          title: 'Theme',
          find: 'dark light mode colour',
          wide: true,
          control: (
            <Group
              look="sch"
              label="Theme"
              value={s.theme}
              options={[
                { value: 'system', label: 'Follow system' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
              onChange={(v) => set('theme', v)}
            />
          ),
        },
        {
          id: 'motion',
          title: 'Motion',
          text: s.motion === 'reduced' ? 'Nothing moves by itself' : undefined,
          find: 'animation reduced',
          wide: true,
          control: (
            <Group
              look="sch"
              label="Motion"
              value={s.motion}
              options={[
                { value: 'system', label: 'Follow system' },
                { value: 'full', label: 'Full' },
                { value: 'reduced', label: 'Reduced' },
              ]}
              onChange={(v) => set('motion', v)}
            />
          ),
        },
      ],
    },
    {
      id: 'about',
      title: 'About',
      icon: 'info',
      rows: [
        {
          id: 'ver',
          title: isNative && apk.current ? `Material Music ${apk.current.versionName}` : 'Material Music',
          text: versionText,
          find: 'version update',
          button: ready ? (isNative ? 'Install' : 'Reload') : 'Check for updates',
          busy: !ready && (looking === 'now' || looking === 'found'),
          onClick: () => (ready ? void (isNative ? nativeUpdates.install() : appUpdate.apply()) : void look()),
        },
        pwa.canInstall && !pwa.installed && !isNative && { id: 'pwa', title: 'Install as an app', text: 'Its own window and icon, and it opens faster', find: 'pwa desktop', button: 'Install', onClick: () => void appUpdate.install() },
        !isNative && {
          id: 'keys',
          title: 'Keyboard shortcuts',
          find: 'space ctrl esc keys',
          more: [
            { name: 'Play or pause', key: 'Space' },
            { name: 'Search', key: 'Ctrl K, or /' },
            { name: 'Close what’s on top', key: 'Esc' },
            { name: 'Move a song in Up next', key: 'Alt ↑ or ↓' },
            { name: 'Remove a song from Up next', key: 'Delete' },
          ],
        },
        {
          id: 'data',
          title: 'Where the data comes from',
          text: 'Seven services, thank you',
          find: 'credits musicbrainz deezer lrclib wikipedia ticketmaster open-meteo',
          more: [
            { name: 'Releases and album details', is: 'MusicBrainz' },
            { name: 'Previews and related artists', is: 'Deezer' },
            { name: 'Covers', is: 'Cover Art Archive' },
            { name: 'Lyrics', is: 'LRCLIB' },
            { name: 'Artist descriptions', is: 'Wikipedia' },
            { name: 'Concerts', is: 'Ticketmaster' },
            { name: 'Cities', is: 'Open-Meteo' },
          ],
        },
      ],
    },
  ]
}

/** The files from before everything moved to the cloud, still in Drive. */
function useOldCopies() {
  const cloud = useCloud()
  const lib = useLibrary()
  const toast = useToast()
  const [list, setList] = useState<LegacyFile[] | null>(null)
  const [busy, setBusy] = useState(false)
  const on = cloud.status === 'on'
  useEffect(() => {
    if (!on || busy) return
    let live = true
    listLegacyFiles()
      .then((f) => live && setList(f))
      .catch(() => live && setList(null))
    return () => {
      live = false
    }
  }, [on, busy])
  // only once this device has copied all of its own
  const safe = MOVED.every((x) => isMigratedHere(x)) && lib.live
  const remove = async () => {
    if (!list?.length) return
    setBusy(true)
    try {
      await trashLegacyFiles(list)
      const b = await whenCloud()
      await b?.update<MigrationDoc>('meta/migration', (cur) => ({ ...cur, trashedAt: Date.now() })).catch(() => undefined)
      toast.show({ icon: 'check', text: 'Old copies deleted. They’re in your Drive’s trash for 30 days' })
    } catch {
      toast.show({ icon: 'alert', tone: 'danger', text: 'The old copies couldn’t be deleted. Try again in a while' })
    } finally {
      setBusy(false)
    }
  }
  const text = busy ? 'Deleting…' : !list ? (on ? 'Checking Drive…' : 'Shown once connected') : !list.length ? 'None left' : safe ? `${n(list.length)} ${list.length === 1 ? 'file' : 'files'} from before the move` : 'This device is still copying them to the cloud'
  return { list, safe, busy, remove, text }
}
