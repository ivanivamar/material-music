/**
 * Google sign-in (Google Identity Services, token model — no backend).
 *
 * Browser (PC): when the site has its token helper (`/api/auth`, part of the Firebase `api` function in
 * firebase/functions, which holds the OAuth client secret), sign-in is a redirect: the page goes to
 * `/api/auth/start` → Google → `/api/auth/callback`, the helper swaps the code for tokens and keeps the
 * refresh token in an HttpOnly cookie, and sends the browser back to `/?auth_done=1` (state/authRedirect.ts).
 * The app then gets its 1-hour access token from `/api/auth/refresh`, and silently a new one 5 min before
 * it runs out, on wake-up, when the connection comes back and on a 401 — so you sign in once, not every
 * hour. (Nov 29, 2026: replaces the popup code flow, which stopped returning its result on the live site.) Without the helper (local
 * `npm run dev`, or the Firebase secret not set) it falls back to the token model: a ~1 hour
 * token and no refresh, so the session becomes `expired` and one click on "Sign in again" renews it.
 *
 * Persisted in localStorage `material-music.session.v1`. With the token helper only the account is saved:
 * the access token stays in memory and a reload gets a new one from `/api/auth/refresh` (the refresh
 * token is in the HttpOnly cookie), so a script that reads localStorage finds no Drive token. Without
 * the helper (token model) the token is saved too, so a reload inside the hour stays signed in.
 *
 * Android app (step 7): Google blocks this web flow inside a WebView, so the APK signs in natively
 * (Play services AuthorizationClient via MaterialMusicNative). Play services can hand out a fresh token
 * silently at any time, so on Android the session never shows "expired" in normal use: tokens are
 * renewed 5 min before they run out, when the app comes back to the foreground, and on a 401.
 */
import { useSyncExternalStore } from 'react'
import { DRIVE_SCOPE, GOOGLE_CLIENT_ID } from '../config'
import { isNative, MaterialMusicNative } from '../native/bridge'
import { authErrorText, readAuthReturn, startUrl } from './authRedirect'

export interface Account {
  email: string
  name: string
  photo?: string
}

export type SessionStatus = 'signed-out' | 'signed-in' | 'expired'

export interface Session {
  status: SessionStatus
  account: Account | null
  /** true while the Google popup is open */
  pending: boolean
  /** last sign-in failure, shown under the button */
  error: string | null
}

interface Stored {
  token: string
  expiresAt: number
  account: Account | null
  /** the browser session can be renewed through the site's token helper (`/api/auth/refresh`) */
  renew?: 'server'
}

const KEY = 'material-music.session.v1'
/** treat the token as expired a minute early so in-flight requests don't race the deadline */
const SKEW_MS = 60_000

let stored: Stored | null = readStored()
let state: Session = {
  // Android / token helper: a stale token is renewed silently right after boot (see the end of this file)
  status: !stored ? 'signed-out' : isLive(stored) || (canRenew(stored) && !!stored.account) ? 'signed-in' : 'expired',
  account: stored?.account ?? null,
  pending: false,
  error: null,
}
const listeners = new Set<() => void>()
let expiryTimer = 0

function readStored(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}
function writeStored(s: Stored | null) {
  try {
    // web + token helper: never write the access token (see the header comment)
    if (s) localStorage.setItem(KEY, JSON.stringify(s.renew === 'server' ? { ...s, token: '', expiresAt: 0 } : s))
    else localStorage.removeItem(KEY)
  } catch {
    /* private mode: session lasts until reload */
  }
}
function isLive(s: Stored) {
  return Date.now() < s.expiresAt - SKEW_MS
}
/** Can a new token be had without the user (Play services on Android, the token helper on the web)? */
function canRenew(s: Stored | null): boolean {
  return isNative || s?.renew === 'server'
}

// A token saved by an older build: take it out of localStorage now (it stays usable in memory).
if (stored?.renew === 'server' && stored.token) writeStored(stored)

function set(patch: Partial<Session>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

/** Renewable sessions: renew this long before the token runs out */
const RENEW_EARLY_MS = 5 * 60_000

function armExpiry() {
  window.clearTimeout(expiryTimer)
  if (!stored || !stored.token) return
  const ms = stored.expiresAt - SKEW_MS - Date.now()
  // setTimeout can't take more than ~24 days; tokens last an hour, so this is fine
  if (canRenew(stored)) expiryTimer = window.setTimeout(() => void sessionStore.refresh().then((ok) => ok || sessionStore.expire()), Math.max(0, ms - RENEW_EARLY_MS))
  else if (ms > 0) expiryTimer = window.setTimeout(() => sessionStore.expire(), ms)
}
armExpiry()

/* ── Token helper (Firebase `api` function, web only) ── */

const AUTH_API = `${import.meta.env.BASE_URL}api/auth/`
interface HelperTokens {
  access_token: string
  expires_in: number
  scope: string
  refresh?: boolean
}

let helperProbe: Promise<boolean> | null = null
/** Is the token helper deployed and configured on this origin? (dev server: no — it answers index.html) */
function helperAvailable(): Promise<boolean> {
  if (isNative) return Promise.resolve(false)
  helperProbe ??= fetch(`${AUTH_API}status`, { credentials: 'same-origin', cache: 'no-store' })
    .then(async (r) => r.ok && (r.headers.get('content-type') ?? '').includes('application/json') && !!((await r.json()) as { configured?: boolean }).configured)
    .catch(() => false)
  // a network failure shouldn't stick for the whole session
  void helperProbe.then((ok) => ok || (helperProbe = null))
  return helperProbe
}

class HelperError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function helper<T>(action: 'refresh' | 'logout', body?: unknown): Promise<T> {
  const res = await fetch(AUTH_API + action, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-Material-Music': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const j = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string }
  if (!res.ok) throw new HelperError(res.status, j.message || j.error || `Sign-in helper answered ${res.status}`)
  return j
}

/* ── Google Identity Services loader ───────────────── */

let gisPromise: Promise<void> | null = null
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  gisPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      gisPromise = null
      reject(new Error('Could not reach Google. Check the connection and try again.'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}
/** Start loading early (sign-in screen mount) so the popup opens inside the click's user gesture. */
export const preloadGoogle = () => {
  if (isNative) return
  void loadGis().catch(() => {})
  void helperAvailable()
}

function popupError(err: google.accounts.oauth2.ClientConfigError): string {
  return err.type === 'popup_closed'
    ? 'The Google window was closed before signing in.'
    : err.type === 'popup_failed_to_open'
      ? 'The browser blocked the Google window. Allow pop-ups for this site.'
      : err.message || 'Sign-in failed.'
}

let client: google.accounts.oauth2.TokenClient | null = null
/** the sign-in being waited for: a cancelled one no longer counts */
let attempt = 0
let pendingResolve: ((r: google.accounts.oauth2.TokenResponse) => void) | null = null
let pendingReject: ((e: Error) => void) | null = null

function tokenClient() {
  client ??= google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE,
    callback: (resp) => {
      if (resp.error) pendingReject?.(new Error(resp.error_description || resp.error))
      else pendingResolve?.(resp)
    },
    error_callback: (err) => pendingReject?.(new Error(popupError(err))),
  })
  return client
}

async function fetchAccount(token: string): Promise<Account | null> {
  // Drive's about endpoint returns the user without needing extra (profile/email) scopes
  const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) return null
  const { user } = (await res.json()) as { user: { displayName?: string; emailAddress?: string; photoLink?: string } }
  return { email: user.emailAddress ?? '', name: user.displayName ?? '', photo: user.photoLink }
}

/** Seconds left on a token, from Google's tokeninfo (a cached Play services token may be part-used). */
async function tokenLifetimeMs(token: string): Promise<number> {
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`)
    if (res.ok) {
      const s = Number(((await res.json()) as { expires_in?: string | number }).expires_in)
      if (s > 0) return s * 1000
    }
  } catch {
    /* offline or blocked: assume a conservative lifetime */
  }
  return 30 * 60_000
}

/** Store a fresh token (both platforms) and announce an account switch. */
async function adopt(token: string, expiresAt: number, withAccount: boolean, renew?: 'server') {
  const account = (withAccount ? await fetchAccount(token).catch(() => null) : null) ?? state.account
  const switched = !!state.account && !!account && state.account.email !== account.email
  stored = { token, expiresAt, account, ...(renew ? { renew } : {}) }
  writeStored(stored)
  armExpiry()
  set({ status: 'signed-in', account, pending: false, error: null })
  if (switched) accountSwitchListeners.forEach((l) => l())
}

function revokeRemote(token: string) {
  // fire-and-forget; works from any origin (no-cors POST)
  void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST', mode: 'no-cors' }).catch(() => {})
}

function nativeError(e: unknown): string {
  const err = e as { code?: string; message?: string }
  if (err?.code === 'cancelled') return 'Sign-in was cancelled.'
  return err?.message || 'Sign-in failed.'
}

let refreshing: Promise<boolean> | null = null

/* ── Public API ─────────────────────────────────────── */

export const sessionStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },

  /** Current access token, or null when signed out / expired. */
  token(): string | null {
    if (!stored) return null
    if (!isLive(stored)) {
      if (state.status === 'signed-in') sessionStore.expire()
      return null
    }
    return stored.token
  },

  /** Token + expiry for the native player (null when signed out / expired). */
  tokenInfo(): { token: string; expiresAt: number } | null {
    return stored?.token && isLive(stored) ? { token: stored.token, expiresAt: stored.expiresAt } : null
  },

  /** A usable token, renewing it first if this session can (Android, or the web token helper). */
  async ensureToken(): Promise<string | null> {
    if (stored?.token && isLive(stored)) return stored.token
    if (!canRenew(stored)) return sessionStore.token()
    return (await sessionStore.refresh()) ? sessionStore.token() : null
  },

  /**
   * Get a new token without any UI: Play services on Android, the token helper's refresh token on
   * the web. Resolves false when the session can't renew, when signed out, or if Google needs the
   * user (then the session shows "expired").
   */
  refresh(): Promise<boolean> {
    if (!canRenew(stored) || !stored?.account) return Promise.resolve(false)
    if (!isNative) {
      refreshing ??= (async () => {
        try {
          const t = await helper<HelperTokens>('refresh')
          await adopt(t.access_token, Date.now() + Number(t.expires_in) * 1000, false, 'server')
          return true
        } catch (e) {
          // 401: the grant is gone (revoked, or unused for 6 months) → sign in again
          if (e instanceof HelperError && e.status === 401 && stored) {
            stored = { ...stored, renew: undefined }
            writeStored(stored)
          }
          return false
        } finally {
          refreshing = null
        }
      })()
      return refreshing
    }
    refreshing ??= (async () => {
      try {
        // drop the cached (old or rejected) token so Play services mints a full-length one
        if (stored?.token) await MaterialMusicNative.clearToken({ token: stored.token }).catch(() => {})
        const { accessToken } = await MaterialMusicNative.authorize({ interactive: false })
        await adopt(accessToken, Date.now() + (await tokenLifetimeMs(accessToken)), false)
        return true
      } catch {
        return false
      } finally {
        refreshing = null
      }
    })()
    return refreshing
  },

  /**
   * Opens the Google popup. Call from a click handler (pop-up blockers need the user gesture).
   * `switchAccount` forces the account chooser.
   */
  async signIn(opts: { switchAccount?: boolean } = {}) {
    const my = ++attempt
    set({ pending: true, error: null })
    if (isNative) {
      try {
        if (opts.switchAccount && stored?.token) {
          // revoking makes Google ask again, which shows the account chooser
          revokeRemote(stored.token)
          await MaterialMusicNative.clearToken({ token: stored.token }).catch(() => {})
        }
        const { accessToken } = await MaterialMusicNative.authorize({ interactive: true })
        if (my !== attempt) return
        await adopt(accessToken, Date.now() + (await tokenLifetimeMs(accessToken)), true)
      } catch (e) {
        if (my === attempt) set({ pending: false, error: nativeError(e) })
      }
      return
    }
    try {
      // GIS needs the popup opened inside the click, so both of these were warmed up by preloadGoogle()
      const [, helperUp] = await Promise.all([loadGis(), helperAvailable()])
      if (my !== attempt) return
      if (helperUp) {
        // stay-signed-in: leave for Google; the helper sends the browser back to /?auth_done=1 (see the end of this file)
        window.location.assign(startUrl(AUTH_API, { hint: state.account?.email, switchAccount: opts.switchAccount }))
        return
      }
      // no helper (local dev without its secrets): the token popup, about an hour per sign-in
      const resp = await new Promise<google.accounts.oauth2.TokenResponse>((resolve, reject) => {
        pendingResolve = resolve
        pendingReject = reject
        // Default prompt (no '' and no login_hint): Google then shows the Drive consent again when
        // the grant was revoked (e.g. by Sign out), instead of closing the popup with nothing.
        tokenClient().requestAccessToken(opts.switchAccount ? { prompt: 'select_account' } : {})
      })
      if (!google.accounts.oauth2.hasGrantedAllScopes(resp, DRIVE_SCOPE)) {
        throw new Error('Material Music needs access to Google Drive to read your library. Tick the Drive box when Google asks.')
      }
      await adopt(resp.access_token, Date.now() + Number(resp.expires_in) * 1000, true)
    } catch (e) {
      if (my === attempt) set({ pending: false, error: (e as Error).message })
    } finally {
      if (my === attempt) pendingResolve = pendingReject = null
    }
  },

  /** Stop waiting for Google. An answer that still comes is ignored. */
  cancelSignIn() {
    attempt++
    pendingReject?.(new Error('cancelled'))
    pendingResolve = pendingReject = null
    set({ pending: false, error: null })
  },

  /** Token ran out or Drive answered 401. Keeps the account so "Sign in again" can hint it. */
  expire() {
    if (!stored) return
    if (canRenew(stored) && state.status === 'signed-in') {
      // try a silent renewal first; only show "expired" if Google needs the user
      void sessionStore.refresh().then((ok) => ok || sessionStore.markExpired())
      return
    }
    sessionStore.markExpired()
  },

  markExpired() {
    if (!stored) return
    stored = { ...stored, token: '', expiresAt: 0 }
    writeStored(stored)
    window.clearTimeout(expiryTimer)
    if (state.status !== 'expired') set({ status: 'expired' })
  },

  signOut() {
    try {
      sessionStorage.setItem(SIGNED_OUT_KEY, '1')
    } catch {
      /* storage unavailable */
    }
    const token = stored?.token
    if (token && isNative) {
      revokeRemote(token)
      void MaterialMusicNative.clearToken({ token }).catch(() => {})
    } else if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token)
    // the helper revokes the refresh token and clears its cookie
    if (stored?.renew === 'server') void helper('logout').catch(() => {})
    stored = null
    writeStored(null)
    window.clearTimeout(expiryTimer)
    set({ status: 'signed-out', account: null, pending: false, error: null })
    signOutListeners.forEach((l) => l())
  },
}

const signOutListeners = new Set<() => void>()
const accountSwitchListeners = new Set<() => void>()
/** Library / caches clear themselves on sign-out or when a different Google account signs in. */
/** set by sign-out, so the sign-in screen can say what happened */
export const SIGNED_OUT_KEY = 'material-music.signedOut'

export function onAccountReset(l: () => void) {
  signOutListeners.add(l)
  accountSwitchListeners.add(l)
  return () => {
    signOutListeners.delete(l)
    accountSwitchListeners.delete(l)
  }
}

export function useSession(): Session {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, sessionStore.get)
}

declare global {
  interface Window {
    google?: typeof google
  }
}

// Renewable sessions (Android, web with the token helper): renew a stale token right after boot,
// whenever the app comes back to the foreground (timers are throttled / frozen in the background)
// and when the connection returns (an offline renewal attempt left the session "expired").
let lastAttempt = 0
const renewIfNeeded = () => {
  if (!stored || !canRenew(stored) || state.status === 'signed-out') return
  const stale = !stored.token || stored.expiresAt - SKEW_MS - Date.now() < RENEW_EARLY_MS
  if (!stale || (state.status === 'expired' && Date.now() - lastAttempt < 10_000)) return
  lastAttempt = Date.now()
  void sessionStore.refresh().then((ok) => ok || sessionStore.markExpired())
}
/** Back from Google through the helper: get the first access token (and the account) from /refresh. */
async function finishRedirect() {
  set({ pending: true, error: null })
  try {
    const t = await helper<HelperTokens>('refresh')
    if (!t.scope.split(' ').includes(DRIVE_SCOPE)) throw new Error(authErrorText('scope'))
    await adopt(t.access_token, Date.now() + Number(t.expires_in) * 1000, true, 'server')
  } catch (e) {
    set({ pending: false, error: e instanceof HelperError ? authErrorText('exchange') : (e as Error).message })
  }
}

if (!isNative && typeof window !== 'undefined') {
  const { ret, clean } = readAuthReturn(window.location.href)
  if (ret) {
    // take the marker off the address so a reload or a shared link doesn't repeat it
    window.history.replaceState(window.history.state, '', clean)
    if (ret.kind === 'done') void finishRedirect()
    else set({ error: authErrorText(ret.reason) })
  }
}

renewIfNeeded()
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && renewIfNeeded())
window.addEventListener('online', renewIfNeeded)
