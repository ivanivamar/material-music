/**
 * Material Music token helper — `/api/auth/*` on the app's own origin (Firebase Hosting → the `api` function,
 * see ../index.ts).
 *
 * Why: in the browser, Google's token model only hands out 1-hour access tokens and can't renew them
 * without a popup, so the PC app asked to sign in again every hour. The authorization-code flow
 * gives a long-lived refresh token, but swapping a code for tokens needs the OAuth client secret,
 * which must not ship in the app. This function holds the secret and the refresh token:
 *
 *   GET  /api/auth/start[?hint=email][&switch=1] → 302 to Google's consent page (redirect sign-in)
 *   GET  /api/auth/callback?code&state     → checks the state, swaps the code, sets the cookie, 302 to /
 *                                            (errors: 302 to /?auth_error=state|denied|exchange|config)
 *   POST /api/auth/exchange  { code[, redirect_uri] } → { access_token, expires_in, scope, refresh } + cookie
 *   POST /api/auth/refresh              → { access_token, expires_in, scope }             (401 = sign in again)
 *   POST /api/auth/logout               → revokes the refresh token, clears the cookie
 *   GET  /api/auth/status               → { configured, session }
 *
 * Redirect sign-in (Nov 2026): the GIS popup code flow stopped handing its result back to the page on the
 * live site, so the app now leaves for Google (/start) and comes back through /callback; then it asks
 * /refresh for an access token like on any later visit.
 *
 * The refresh token lives only in an HttpOnly, Secure cookie on this origin (`__Host-material_music_rt`), so
 * page scripts can never read it. Firebase Hosting forwards one cookie only, so it also carries the
 * sign-in's anti-forgery state while Google's page is open: its value is JSON {"rt": …, "st": …}
 * (an older plain value is read as the refresh token). It is SameSite=Lax, not Strict, because the
 * browser must send it on the return from Google (a top-level GET from another site); POSTs need the
 * `X-Material-Music: 1` header and a same-origin `Origin` (CSRF guard). Nothing else is stored anywhere.
 *
 * Firebase secrets GOOGLE_CLIENT_ID (the "Web" client id) and GOOGLE_CLIENT_SECRET (its
 * secret): `firebase functions:secrets:set …`, then deploy the function.
 * Without them every call answers 501 and the app keeps the old hourly sign-in.
 */
import { fromApp } from './fromApp.ts'


interface Env {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}

interface Ctx {
  request: Request
  env: Env
  params: { action?: string | string[] }
}

const COOKIE = '__Host-material_music_rt'
const MAX_AGE = 180 * 24 * 3600 // Google keeps an unused refresh token for 6 months
const STATE_MAX_AGE = 15 * 60 // the sign-in state: long enough to finish Google's pages
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
/** Full Drive: keep in step with app/src/config.ts DRIVE_SCOPE (the app reads its account from Drive's about) */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })

/** What the one cookie holds: the refresh token, and the sign-in state while Google's page is open. */
export interface AuthCookie {
  rt?: string
  st?: string
}

/** Cookie value → { rt, st }. A plain (pre-JSON) value is a refresh token. */
export function parseAuthCookie(value: string | null): AuthCookie {
  if (!value) return {}
  if (value.startsWith('{')) {
    try {
      const o = JSON.parse(value) as AuthCookie
      return { ...(typeof o.rt === 'string' && o.rt ? { rt: o.rt } : {}), ...(typeof o.st === 'string' && o.st ? { st: o.st } : {}) }
    } catch {
      return {}
    }
  }
  return { rt: value }
}

/** { rt, st } → the Set-Cookie header (empty → clears it). */
export function authCookieHeader(c: AuthCookie): string {
  const v: AuthCookie = { ...(c.rt ? { rt: c.rt } : {}), ...(c.st ? { st: c.st } : {}) }
  if (!v.rt && !v.st) return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
  // only a pending sign-in (no refresh token yet): keep it short
  const maxAge = v.rt ? MAX_AGE : STATE_MAX_AGE
  return `${COOKIE}=${encodeURIComponent(JSON.stringify(v))}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}

function readCookie(req: Request): string | null {
  const raw = req.headers.get('cookie') ?? ''
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i) === COOKIE) {
      try {
        return decodeURIComponent(part.slice(i + 1)) || null
      } catch {
        return null
      }
    }
  }
  return null
}
const readAuth = (req: Request) => parseAuthCookie(readCookie(req))

/** The state must come back exactly as it was sent (both present, same length, constant-time compare). */
export function stateMatches(sent: string | undefined, got: string | null): boolean {
  if (!sent || !got || sent.length !== got.length) return false
  let d = 0
  for (let i = 0; i < sent.length; i++) d |= sent.charCodeAt(i) ^ got.charCodeAt(i)
  return d === 0
}

function randomState(): string {
  const b = new Uint8Array(24)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}

const redirect = (to: string, cookie?: string) =>
  new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } })

async function google(env: Env, params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, ...params }),
  })
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    refresh_token?: string
    scope?: string
    error?: string
    error_description?: string
  }
  return { ok: res.ok && !!body.access_token, status: res.status, body }
}

export async function onRequest({ request, env, params }: Ctx): Promise<Response> {
  const action = Array.isArray(params.action) ? params.action[0] : params.action
  const configured = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)

  const site = new URL(request.url).origin
  const callbackUri = `${site}/api/auth/callback`

  if (action === 'status' && request.method === 'GET') return json({ configured, session: !!readAuth(request).rt })

  if (action === 'start' && request.method === 'GET') {
    if (!configured) return redirect('/?auth_error=config')
    const q = new URL(request.url).searchParams
    const cur = readAuth(request)
    const st = randomState()
    const p = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      redirect_uri: callbackUri,
      response_type: 'code',
      scope: DRIVE_SCOPE,
      access_type: 'offline',
      include_granted_scopes: 'false',
      state: st,
    })
    const hint = q.get('hint')
    if (hint && !q.get('switch')) p.set('login_hint', hint)
    // Google only sends a refresh token on consent: ask for it when there's none to keep
    const prompts = [q.get('switch') ? 'select_account' : '', cur.rt ? '' : 'consent'].filter(Boolean)
    if (prompts.length) p.set('prompt', prompts.join(' '))
    return redirect(`${AUTH_URL}?${p}`, authCookieHeader({ rt: cur.rt, st }))
  }

  if (action === 'callback' && request.method === 'GET') {
    const q = new URL(request.url).searchParams
    const cur = readAuth(request)
    // the state is spent either way
    const cleared = authCookieHeader({ rt: cur.rt })
    if (!stateMatches(cur.st, q.get('state'))) return redirect('/?auth_error=state', cleared)
    if (q.get('error')) return redirect(`/?auth_error=${q.get('error') === 'access_denied' ? 'denied' : 'google'}`, cleared)
    const code = q.get('code')
    if (!code) return redirect('/?auth_error=google', cleared)
    if (!configured) return redirect('/?auth_error=config', cleared)
    const r = await google(env, { code, grant_type: 'authorization_code', redirect_uri: callbackUri })
    if (!r.ok) return redirect('/?auth_error=exchange', cleared)
    if (!(r.body.scope ?? '').split(' ').includes(DRIVE_SCOPE)) return redirect('/?auth_error=scope', cleared)
    // a new refresh token replaces the old one; none (Google re-uses the grant) keeps the old one
    return redirect('/?auth_done=1', authCookieHeader({ rt: r.body.refresh_token || cur.rt }))
  }

  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  // CSRF: same-origin fetches only (the cookie is SameSite=Strict as well)
  const origin = request.headers.get('origin')
  if (!fromApp((h) => request.headers.get(h)) || (origin && origin !== new URL(request.url).origin)) return json({ error: 'forbidden' }, 403)
  if (!configured) return json({ error: 'not_configured' }, 501)

  if (action === 'exchange') {
    const { code, redirect_uri } = (await request.json().catch(() => ({}))) as { code?: string; redirect_uri?: string }
    if (!code) return json({ error: 'missing_code' }, 400)
    // GIS popup code flow: the redirect URI is the literal "postmessage"; a redirect flow sends this site's callback
    if (redirect_uri && redirect_uri !== 'postmessage' && redirect_uri !== callbackUri) return json({ error: 'bad_redirect_uri' }, 400)
    const r = await google(env, { code, grant_type: 'authorization_code', redirect_uri: redirect_uri || 'postmessage' })
    if (!r.ok) return json({ error: r.body.error ?? 'exchange_failed', message: r.body.error_description }, 400)
    const out = { access_token: r.body.access_token, expires_in: r.body.expires_in ?? 3600, scope: r.body.scope ?? '', refresh: !!r.body.refresh_token }
    // Google only sends a refresh token when the user grants offline access; keep the old one otherwise
    return json(out, 200, r.body.refresh_token ? { 'set-cookie': authCookieHeader({ rt: r.body.refresh_token }) } : {})
  }

  if (action === 'refresh') {
    const rt = readAuth(request).rt
    if (!rt) return json({ error: 'no_session' }, 401)
    const r = await google(env, { refresh_token: rt, grant_type: 'refresh_token' })
    if (!r.ok) {
      // revoked / expired grant → forget it; anything else (Google hiccup) → let the app retry
      if (r.body.error === 'invalid_grant') return json({ error: 'invalid_grant' }, 401, { 'set-cookie': authCookieHeader({}) })
      return json({ error: r.body.error ?? 'refresh_failed' }, 502)
    }
    // slide the cookie's lifetime forward on every use (and move an old plain value to the JSON form)
    return json(
      { access_token: r.body.access_token, expires_in: r.body.expires_in ?? 3600, scope: r.body.scope ?? '' },
      200,
      { 'set-cookie': authCookieHeader({ rt }) },
    )
  }

  if (action === 'logout') {
    const rt = readAuth(request).rt
    if (rt) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(rt)}`, { method: 'POST' }).catch(() => {})
    return json({ ok: true }, 200, { 'set-cookie': authCookieHeader({}) })
  }

  return json({ error: 'not_found' }, 404)
}
