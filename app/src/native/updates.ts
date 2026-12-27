/**
 * Android app updates. GitHub Actions publishes every Android build as a GitHub Release tagged
 * `android-<versionCode>` with the APK attached (.github/workflows/android.yml). On launch (and when the app
 * returns to the foreground, at most every 6 h) the app compares the newest one with its own versionCode
 * (by versionCode, not by date or list order; the list is fetched uncached).
 *
 * On Wi-Fi the APK is downloaded at once and quietly, so "Install" is all that's left; on mobile data it asks
 * first. Android installs it (android/…/AppUpdate.java; same signing key → in place): the first time it asks to
 * allow installs from this app, and coming back from that page goes on by itself. If it can't be done here, the
 * APK still opens in the browser.
 */
import { useSyncExternalStore } from 'react'
import { isNative, MaterialMusicNative, type NativeAppInfo } from './bridge'

const REPO = 'ivanivamar/material-music'
const EVERY_MS = 6 * 60 * 60 * 1000

export interface AppRelease {
  versionCode: number
  versionName: string
  url: string
}

export type UpdatePhase = 'found' | 'downloading' | 'ready' | 'installing' | 'failed'

interface UpdateState {
  current: NativeAppInfo | null
  available: AppRelease | null
  phase: UpdatePhase
  percent: number
  /** the download was asked for (a quiet one isn't worth a message) */
  asked: boolean
  /** Android has allowed this app to install its updates */
  allowed: boolean
  error: string
}

let state: UpdateState = { current: null, available: null, phase: 'found', percent: 0, asked: false, allowed: true, error: '' }
const listeners = new Set<() => void>()
const set = (patch: Partial<UpdateState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

let lastCheck = 0
let started = false

interface GhRelease {
  tag_name: string
  name?: string
  draft: boolean
  prerelease: boolean
  assets: { name: string; browser_download_url: string }[]
}

async function check(): Promise<AppRelease | null> {
  lastCheck = Date.now()
  try {
    const current = state.current ?? (await MaterialMusicNative.appInfo())
    if (!state.current) set({ current })
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    })
    if (!res.ok) return state.available
    const releases = (await res.json()) as GhRelease[]
    let best: AppRelease | null = null
    for (const r of releases) {
      const m = /^android-(\d+)$/.exec(r.tag_name)
      const apk = r.assets.find((a) => a.name.endsWith('.apk'))
      if (!m || !apk || r.draft || r.prerelease) continue
      const code = Number(m[1])
      if (!best || code > best.versionCode) best = { versionCode: code, versionName: r.name || r.tag_name, url: apk.browser_download_url }
    }
    const available = best && best.versionCode > current.versionCode ? best : null
    if (state.phase === 'installing') return state.available
    // another version than the one at hand: start over with it
    if (available?.versionCode !== state.available?.versionCode) set({ available, phase: 'found', percent: 0, asked: false, error: '' })
    if (available) await prepare(available)
    return available
  } catch {
    /* offline: try again later */
    return state.available
  }
}

/** Is it downloaded already? If not, and it costs nothing, get it. */
async function prepare(r: AppRelease) {
  const i = await MaterialMusicNative.updateInfo()
  set({ allowed: i.allowed })
  if (i.ready === r.versionCode) return set({ phase: 'ready', error: '' })
  if (!i.metered && (state.phase === 'found' || state.phase === 'failed')) void download(false)
}

let running: Promise<boolean> | null = null
function download(asked: boolean): Promise<boolean> {
  const r = state.available
  if (!r) return Promise.resolve(false)
  if (asked) set({ asked: true })
  return (running ??= (async () => {
    set({ phase: 'downloading', percent: 0, error: '' })
    try {
      await MaterialMusicNative.downloadUpdate({ url: r.url, versionCode: r.versionCode })
      set({ phase: 'ready' })
      return true
    } catch {
      // a quiet one just waits for the next check, or for a press
      set(state.asked ? { phase: 'failed', error: 'Couldn’t download the update.' } : { phase: 'found' })
      return false
    } finally {
      running = null
    }
  })())
}

/** The settings page to allow installs is open: go on when the app is back. */
let waiting = false

async function install() {
  // a newer build may have finished since the message appeared: take the newest one
  await Promise.race([check(), new Promise((r) => window.setTimeout(r, 4000))])
  if (!state.available) return
  if (state.phase !== 'ready' && !(await download(true))) return
  const r = state.available
  set({ phase: 'installing', error: '' })
  try {
    const { started } = await MaterialMusicNative.installUpdate({ versionCode: r.versionCode })
    if (!started) {
      waiting = true
      set({ phase: 'ready' })
    }
  } catch (e) {
    set({ phase: 'failed', error: e instanceof Error && e.message ? e.message : 'The update couldn’t be installed.' })
  }
}

async function goOn() {
  waiting = false
  const { allowed } = await MaterialMusicNative.updateInfo()
  set({ allowed })
  if (allowed) void install()
}

export function initNativeUpdates() {
  if (!isNative || started) return
  started = true
  void MaterialMusicNative.addListener('updateProgress', (e) => state.phase === 'downloading' && set({ percent: e.percent }))
  void MaterialMusicNative.addListener('updateEnded', (e) => set(e.message ? { phase: 'failed', error: e.message } : { phase: 'ready' }))
  // already downloaded last time: it can be installed offline too
  void Promise.all([MaterialMusicNative.appInfo(), MaterialMusicNative.updateInfo()])
    .then(([current, i]) => {
      if (i.ready > current.versionCode && !state.available) set({ current, allowed: i.allowed, phase: 'ready', available: { versionCode: i.ready, versionName: `1.0.${i.ready}`, url: '' } })
    })
    .catch(() => {})
    .finally(() => void check())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (waiting) void goOn()
    else if (Date.now() - lastCheck > EVERY_MS) void check()
  })
}

export const nativeUpdates = {
  check,
  install,
  /** The old way, when it can't be done here. */
  async inBrowser() {
    const r = state.available?.url ? state.available : await check()
    if (r?.url) void MaterialMusicNative.openUrl({ url: r.url })
  },
}

/** What the message says and offers; null = nothing to say. */
export function updateMessage(s: UpdateState): { key: string; text: string; action?: { label: string; onClick: () => void } } | null {
  const r = s.available
  if (!r) return null
  if (s.phase === 'downloading') return s.asked ? { key: 'downloading', text: `Downloading the update, ${s.percent}%` } : null
  if (s.phase === 'installing') return { key: 'installing', text: 'Installing the update. The app will close for a moment.' }
  if (s.phase === 'failed') return { key: `failed${s.error}`, text: s.error, action: { label: 'Open in browser', onClick: () => void nativeUpdates.inBrowser() } }
  if (s.phase === 'ready') return { key: `ready${r.versionCode}${s.allowed}`, text: `Material Music ${r.versionName} is ready.${s.allowed ? '' : ' Android will ask you to allow it, only this time.'}`, action: { label: 'Install', onClick: () => void install() } }
  return { key: `found${r.versionCode}`, text: `Material Music ${r.versionName} is available.`, action: { label: 'Download', onClick: () => void download(true) } }
}

export function useNativeUpdates(): UpdateState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
    () => state,
  )
}
