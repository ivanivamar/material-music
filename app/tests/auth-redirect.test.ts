// Web redirect sign-in: the app's half (state/authRedirect.ts) and the token helper's half
// (firebase/functions/src/api/auth.ts, run here as a plain Request → Response handler). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authErrorText, readAuthReturn, startUrl } from '../src/state/authRedirect.ts'
import { authCookieHeader, onRequest, parseAuthCookie, stateMatches, DRIVE_SCOPE } from '../../firebase/functions/src/api/auth.ts'

const SITE = 'https://music.example.test'
const env = { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'secret' }
const COOKIE = '__Host-material_music_rt'

/** The cookie value from a Set-Cookie header ('' when it clears it). */
function cookieOf(res: Response): { value: string; maxAge: number; header: string } | null {
  const h = res.headers.get('set-cookie')
  if (!h) return null
  const m = new RegExp(`^${COOKIE}=([^;]*);.*Max-Age=(\\d+)`).exec(h)
  assert.ok(m, h)
  return { value: decodeURIComponent(m![1]), maxAge: Number(m![2]), header: h }
}
const jar = (value: string) => `${COOKIE}=${encodeURIComponent(value)}`

async function call(action: string, opts: { method?: string; query?: string; cookie?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers = new Headers(opts.headers)
  if (opts.cookie) headers.set('cookie', opts.cookie)
  const req = new Request(`${SITE}/api/auth/${action}${opts.query ?? ''}`, { method: opts.method ?? 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
  return onRequest({ request: req, env, params: { action } })
}

/** Stub Google's token endpoint for one test. */
function withGoogle(reply: (body: URLSearchParams) => { status?: number; json: unknown }) {
  const real = globalThis.fetch
  const seen: URLSearchParams[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = new URLSearchParams(String(init?.body ?? ''))
    seen.push(body)
    const r = reply(body)
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { seen, restore: () => void (globalThis.fetch = real) }
}

/* ── App side ─────────────────────────────────────────── */

test('startUrl: hint, switch account, nothing', () => {
  assert.equal(startUrl('/api/auth/'), '/api/auth/start')
  assert.equal(startUrl('/api/auth/', { hint: 'a@b.c' }), '/api/auth/start?hint=a%40b.c')
  // switching account never hints the old one
  assert.equal(startUrl('/api/auth/', { hint: 'a@b.c', switchAccount: true }), '/api/auth/start?switch=1')
})

test('readAuthReturn: done, error, nothing; the address is cleaned and keeps the route', () => {
  assert.deepEqual(readAuthReturn(`${SITE}/#/home`), { ret: null, clean: `${SITE}/#/home` })
  assert.deepEqual(readAuthReturn(`${SITE}/?auth_done=1`), { ret: { kind: 'done' }, clean: `${SITE}/` })
  assert.deepEqual(readAuthReturn(`${SITE}/?auth_error=denied#/library`), { ret: { kind: 'error', reason: 'denied' }, clean: `${SITE}/#/library` })
  assert.deepEqual(readAuthReturn(`${SITE}/?x=1&auth_error=`).ret, { kind: 'error', reason: 'google' })
  assert.equal(authErrorText('denied'), 'Sign-in was cancelled.')
  assert.match(authErrorText('whatever'), /didn’t finish/)
})

/* ── Helper: the cookie ───────────────────────────────── */

test('cookie: JSON round trip, legacy plain refresh token, junk', () => {
  assert.deepEqual(parseAuthCookie(null), {})
  assert.deepEqual(parseAuthCookie('1//legacy-refresh'), { rt: '1//legacy-refresh' })
  assert.deepEqual(parseAuthCookie(JSON.stringify({ rt: 'R', st: 'S' })), { rt: 'R', st: 'S' })
  assert.deepEqual(parseAuthCookie(JSON.stringify({ rt: 5, st: '' })), {})
  assert.deepEqual(parseAuthCookie('{not json'), {})
  const set = authCookieHeader({ rt: 'R', st: 'S' })
  assert.match(set, /HttpOnly; Secure; SameSite=Lax$/)
  assert.deepEqual(parseAuthCookie(decodeURIComponent(set.split(';')[0].slice(COOKIE.length + 1))), { rt: 'R', st: 'S' })
  // only a pending sign-in: short-lived; nothing: cleared
  assert.match(authCookieHeader({ st: 'S' }), /Max-Age=900;/)
  assert.match(authCookieHeader({}), /^__Host-material_music_rt=; .*Max-Age=0;/)
})

test('stateMatches: exact match only', () => {
  assert.equal(stateMatches('abc', 'abc'), true)
  assert.equal(stateMatches('abc', 'abd'), false)
  assert.equal(stateMatches('abc', 'abcd'), false)
  assert.equal(stateMatches(undefined, 'abc'), false)
  assert.equal(stateMatches('abc', null), false)
})

/* ── Helper: start / callback ─────────────────────────── */

test('start: Google consent URL with state, redirect URI, offline access; keeps the refresh token', async () => {
  const res = await call('start', { query: '?hint=a%40b.c' })
  assert.equal(res.status, 302)
  const to = new URL(res.headers.get('location')!)
  assert.equal(to.origin + to.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  const q = to.searchParams
  assert.equal(q.get('client_id'), 'cid')
  assert.equal(q.get('redirect_uri'), `${SITE}/api/auth/callback`)
  assert.equal(q.get('response_type'), 'code')
  assert.equal(q.get('scope'), DRIVE_SCOPE)
  assert.equal(q.get('access_type'), 'offline')
  assert.equal(q.get('include_granted_scopes'), 'false')
  assert.equal(q.get('login_hint'), 'a@b.c')
  // no refresh token yet → consent, so Google sends one
  assert.equal(q.get('prompt'), 'consent')
  const c = parseAuthCookie(cookieOf(res)!.value)
  assert.equal(c.st, q.get('state'))
  assert.equal(c.rt, undefined)

  // a session already there (legacy plain cookie): no consent screen, the refresh token rides along
  const again = await call('start', { query: '?switch=1&hint=a%40b.c', cookie: jar('OLD') })
  const q2 = new URL(again.headers.get('location')!).searchParams
  assert.equal(q2.get('prompt'), 'select_account')
  assert.equal(q2.get('login_hint'), null)
  assert.deepEqual(parseAuthCookie(cookieOf(again)!.value), { rt: 'OLD', st: q2.get('state')! })
})

test('callback: wrong or missing state is refused and spends the state', async () => {
  const g = withGoogle(() => ({ json: {} }))
  try {
    let res = await call('callback', { query: '?code=C&state=nope', cookie: jar(JSON.stringify({ rt: 'OLD', st: 'GOOD' })) })
    assert.equal(res.headers.get('location'), '/?auth_error=state')
    assert.deepEqual(parseAuthCookie(cookieOf(res)!.value), { rt: 'OLD' })
    res = await call('callback', { query: '?code=C&state=GOOD' })
    assert.equal(res.headers.get('location'), '/?auth_error=state')
    assert.equal(g.seen.length, 0)
  } finally {
    g.restore()
  }
})

test('callback: cancelled on Google’s page', async () => {
  const res = await call('callback', { query: '?error=access_denied&state=S', cookie: jar(JSON.stringify({ st: 'S' })) })
  assert.equal(res.headers.get('location'), '/?auth_error=denied')
  assert.equal(cookieOf(res)!.maxAge, 0)
})

test('callback: swaps the code with the same redirect URI and stores the refresh token', async () => {
  const g = withGoogle(() => ({ json: { access_token: 'A', expires_in: 3599, refresh_token: 'NEW', scope: DRIVE_SCOPE } }))
  try {
    const res = await call('callback', { query: '?code=C&state=S', cookie: jar(JSON.stringify({ rt: 'OLD', st: 'S' })) })
    assert.equal(res.headers.get('location'), '/?auth_done=1')
    assert.deepEqual(parseAuthCookie(cookieOf(res)!.value), { rt: 'NEW' })
    assert.equal(g.seen[0].get('redirect_uri'), `${SITE}/api/auth/callback`)
    assert.equal(g.seen[0].get('grant_type'), 'authorization_code')
    assert.equal(g.seen[0].get('code'), 'C')
  } finally {
    g.restore()
  }
})

test('callback: no new refresh token keeps the old one; a grant without Drive is refused', async () => {
  let g = withGoogle(() => ({ json: { access_token: 'A', scope: DRIVE_SCOPE } }))
  try {
    const res = await call('callback', { query: '?code=C&state=S', cookie: jar(JSON.stringify({ rt: 'OLD', st: 'S' })) })
    assert.equal(res.headers.get('location'), '/?auth_done=1')
    assert.deepEqual(parseAuthCookie(cookieOf(res)!.value), { rt: 'OLD' })
  } finally {
    g.restore()
  }
  g = withGoogle(() => ({ json: { access_token: 'A', refresh_token: 'R', scope: 'openid' } }))
  try {
    const res = await call('callback', { query: '?code=C&state=S', cookie: jar(JSON.stringify({ st: 'S' })) })
    assert.equal(res.headers.get('location'), '/?auth_error=scope')
  } finally {
    g.restore()
  }
})

/* ── Helper: refresh, unchanged contract ──────────────── */

const post = (action: string, cookie?: string) => call(action, { method: 'POST', cookie, headers: { 'x-material-music': '1', origin: SITE } })

test('refresh: a legacy cookie still works and moves to the JSON form', async () => {
  const g = withGoogle((b) => ({ json: { access_token: `for-${b.get('refresh_token')}`, expires_in: 3599, scope: DRIVE_SCOPE } }))
  try {
    const res = await post('refresh', jar('LEGACY'))
    assert.equal(res.status, 200)
    assert.equal(((await res.json()) as { access_token: string }).access_token, 'for-LEGACY')
    assert.deepEqual(parseAuthCookie(cookieOf(res)!.value), { rt: 'LEGACY' })
  } finally {
    g.restore()
  }
})

test('refresh: no session → 401; revoked grant → 401 and the cookie is cleared; CSRF guard stays', async () => {
  assert.equal((await post('refresh')).status, 401)
  // a sign-in in progress (state only) is not a session
  assert.equal((await post('refresh', jar(JSON.stringify({ st: 'S' })))).status, 401)
  const g = withGoogle(() => ({ status: 400, json: { error: 'invalid_grant' } }))
  try {
    const res = await post('refresh', jar(JSON.stringify({ rt: 'R' })))
    assert.equal(res.status, 401)
    assert.equal(cookieOf(res)!.maxAge, 0)
  } finally {
    g.restore()
  }
  const forged = await call('refresh', { method: 'POST', cookie: jar('R'), headers: { origin: 'https://evil.example' } })
  assert.equal(forged.status, 403)
})

test('status: session means a refresh token, not a pending state', async () => {
  const s = async (cookie?: string) => (await (await call('status', { cookie })).json()) as { configured: boolean; session: boolean }
  assert.deepEqual(await s(), { configured: true, session: false })
  assert.deepEqual(await s(jar(JSON.stringify({ st: 'S' }))), { configured: true, session: false })
  assert.deepEqual(await s(jar('LEGACY')), { configured: true, session: true })
})
