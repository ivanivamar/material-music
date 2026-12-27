/**
 * Web redirect sign-in through the token helper (firebase/functions/src/api/auth.ts): where to send the
 * browser, and what the helper says when it sends it back. Pure, so it can be tested without a browser.
 *
 *   leave:  /api/auth/start?hint=<email>           (switch=1 shows Google's account chooser)
 *   back:   /?auth_done=1                          → ask /api/auth/refresh for the access token
 *           /?auth_error=state|denied|google|exchange|scope|config → show why on the sign-in screen
 */

export function startUrl(authApi: string, opts: { hint?: string | null; switchAccount?: boolean } = {}): string {
  const p = new URLSearchParams()
  if (opts.switchAccount) p.set('switch', '1')
  else if (opts.hint) p.set('hint', opts.hint)
  const q = p.toString()
  return `${authApi}start${q ? `?${q}` : ''}`
}

export type AuthReturn = { kind: 'done' } | { kind: 'error'; reason: string } | null

/** Reads ?auth_done / ?auth_error off the address and gives the address without them. */
export function readAuthReturn(href: string): { ret: AuthReturn; clean: string } {
  const u = new URL(href)
  const done = u.searchParams.get('auth_done')
  const err = u.searchParams.get('auth_error')
  if (done == null && err == null) return { ret: null, clean: href }
  u.searchParams.delete('auth_done')
  u.searchParams.delete('auth_error')
  return { ret: err != null ? { kind: 'error', reason: err || 'google' } : { kind: 'done' }, clean: u.toString() }
}

/** The line the sign-in screen shows when the trip to Google didn't finish. */
export function authErrorText(reason: string): string {
  switch (reason) {
    case 'denied':
      return 'Sign-in was cancelled.'
    case 'scope':
      return 'Material Music needs access to Google Drive to read your library. Tick the Drive box when Google asks.'
    case 'state':
      return 'Sign-in didn’t finish (it took too long or started in another tab). Try again.'
    case 'config':
      return 'The sign-in helper isn’t set up on this site.'
    default:
      return 'Sign-in didn’t finish. Try again.'
  }
}
