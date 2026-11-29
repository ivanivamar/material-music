/**
 * Account menu (DS AccountMenu). Desktop: the avatar in the top bar opens it as a popover; phone: the avatar
 * in the top bar opens it as a bottom sheet, with Downloads in it. You and your library, Your recap with the
 * hours, Downloads (phone), Library health with how many to fix, Settings, then the app's housekeeping
 * (check Drive, install / update, switch account) and Sign out.
 */
import { useMemo } from 'react'
import { Icon, type IconName } from '../design/icons'
import { APP_VERSION, appUpdate, usePwa } from '../lib/pwa'
import { isNative } from '../native/bridge'
import { nativeUpdates, useNativeUpdates } from '../native/updates'
import { useLibrary } from '../state/library'
import { checkDrive } from '../state/checkDrive'
import { sessionStore, useSession } from '../state/session'
import { useHistory } from '../state/history'
import { fmtHours, periodStats, recapYear } from '../state/stats'
import { issueCount, useHealth } from '../state/health'
import { useDownloads } from '../state/downloads'
import { fmtBytes } from '../state/views'
import { go, href, statsHref } from '../shell/routes'
import { nowPlayingStore } from '../state/nowPlaying'
import { noteSignedOut } from '../screens/SignIn'

/** Round avatar: the Google photo, else the initial. */
export function Avatar({ size = 32 }: { size?: number }) {
  const { account } = useSession()
  const initial = (account?.name || account?.email || '?').trim()[0]!.toUpperCase()
  return (
    <span className="sn-art sn-art--round sn-avatar" style={{ '--art-size': `${size}px` } as React.CSSProperties}>
      {account?.photo ? <img src={account.photo} alt="" referrerPolicy="no-referrer" /> : <span className="sn-avatar-i">{initial}</span>}
    </span>
  )
}

/** The avatar button that opens the menu (top bars). */
export function AccountButton() {
  return (
    <button type="button" className="sn-topbar-account" aria-label="Account menu" aria-haspopup="menu" onClick={() => nowPlayingStore.setAccount(!nowPlayingStore.get().account)}>
      <Avatar size={32} />
    </button>
  )
}

function Item({ icon, label, end, run, danger, disabled }: { icon: IconName; label: string; end?: React.ReactNode; run: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`sn-menu-item ${danger ? 'sn-menu-item--danger' : ''} ${disabled ? 'is-disabled' : ''}`}
      onClick={() => {
        nowPlayingStore.setAccount(false)
        run()
      }}
    >
      <Icon name={icon} />
      {label}
      {end != null && <span className="end">{end}</span>}
    </button>
  )
}

export function AccountMenu({ phone }: { phone?: boolean }) {
  const { account, status } = useSession()
  const lib = useLibrary()
  const pwa = usePwa()
  const apk = useNativeUpdates()
  const plays = useHistory().plays
  const health = useHealth()
  const dl = useDownloads()
  const year = recapYear(new Date()) ?? new Date().getFullYear()
  const hours = useMemo(() => (lib.data ? periodStats(lib.data, plays, { year, month: null }).seconds : 0), [lib.data, plays, year])
  const toFix = health ? Object.values(issueCount(health)).reduce((a, b) => a + b, 0) : 0
  const songs = lib.data ? Object.keys(lib.data.tracks).length : 0
  const foot = isNative ? `Sonnar for Android ${apk.current?.versionName ?? ''} · ${APP_VERSION}` : `Sonnar ${APP_VERSION}${pwa.installed ? ' · app' : ''}`
  return (
    <div className={`sn-menu sn-acct-menu ${phone ? 'is-phone' : ''}`} role="menu" aria-label="Account">
      <div className="sn-acct-head">
        <Avatar size={40} />
        <div>
          <b>{account?.name || 'Signed in'}</b>
          <span>{status === 'expired' ? 'Session expired' : `Library on Drive · ${songs.toLocaleString('en-GB')} songs`}</span>
        </div>
      </div>
      <div className="sn-acct-recap">
        <Item icon="insights" label={`Your ${year} recap`} end={hours ? fmtHours(hours) : undefined} run={() => go(statsHref())} />
      </div>
      {phone && dl.available && <Item icon="download" label="Downloads" end={dl.native?.used ? fmtBytes(dl.native.used) : undefined} run={() => go(href('downloads'))} />}
      <Item icon="health_and_safety" label="Library health" end={toFix ? <span className="sn-acct-warn">{toFix}</span> : undefined} run={() => go(href('health'))} />
      <Item icon="settings" label="Settings" run={() => go(href('settings'))} />
      <div className="sn-menu-sep" />
      {status === 'expired' ? (
        <Item icon="login" label="Sign in again" run={() => void sessionStore.signIn()} />
      ) : (
        <Item icon="sync" label={lib.refreshing ? 'Checking Drive…' : 'Check Drive for changes'} disabled={lib.refreshing} run={checkDrive} />
      )}
      {pwa.canInstall && !pwa.installed && <Item icon="install_desktop" label="Install Sonnar" run={() => void appUpdate.install()} />}
      {pwa.updateReady && <Item icon="system_update" label="Reload to update" run={() => appUpdate.apply()} />}
      {apk.available && <Item icon="system_update" label={`Install version ${apk.available.versionName}`} run={() => nativeUpdates.install()} />}
      <Item icon="switch_account" label="Switch account" run={() => void sessionStore.signIn({ switchAccount: true })} />
      <Item icon="logout" label="Sign out" run={() => (noteSignedOut(), sessionStore.signOut())} />
      <div className="sn-acct-foot">{foot}</div>
    </div>
  )
}

