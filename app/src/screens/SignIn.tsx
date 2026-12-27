/**
 * Log in (DS LoginPage): a tilted wall of covers with their glow, the Material Music logo, "Your music, from your own
 * Drive", Continue with Google (a neutral account icon, no Google logo) and three promises.
 * States: idle, signing in (Waiting for your Google account…), a sign-in that didn't finish (Try again),
 * signed out (what that removed), and the session that ran out (Sign in again).
 */
import { useEffect, useState } from 'react'
import { MaterialMusicMark } from '../components/Logo'
import { Icon } from '../design/icons'
import { preloadGoogle, sessionStore, useSession } from '../state/session'
import { useIsPhone } from '../state/viewport'
import { APP_VERSION } from '../lib/pwa'

const BASE = import.meta.env.BASE_URL
/** generated tiles for the wall (no real covers before sign-in) */
const WALL = [200, 290, 30, 160, 350, 110, 250, 60, 320]

function AuthArt() {
  return (
    <div className="sn-auth-art" aria-hidden>
      <div className="sn-glow sn-auth-glow">
        <div className="sn-art">
          <div className="art sn-mix" style={{ '--mix-hue': 260 } as React.CSSProperties} />
        </div>
      </div>
      <div className="sn-auth-wall">
        {WALL.map((h, i) => (
          <div key={i} className={`sn-auth-tile t${i}`}>
            <div className="sn-art">
              <div className="art sn-mix" style={{ '--mix-hue': h } as React.CSSProperties}>
                <span className="sn-mix-mark" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** set by sign-out so the next login page says what happened */
const SIGNED_OUT_KEY = 'material-music.signedOut'
export const noteSignedOut = () => {
  try {
    sessionStorage.setItem(SIGNED_OUT_KEY, '1')
  } catch {
    /* ignore */
  }
}

export function SignIn({ expired = false }: { expired?: boolean }) {
  const s = useSession()
  const phone = useIsPhone()
  const [tried, setTried] = useState(false)
  const [signedOut] = useState(() => {
    try {
      const v = sessionStorage.getItem(SIGNED_OUT_KEY) === '1'
      sessionStorage.removeItem(SIGNED_OUT_KEY)
      return v
    } catch {
      return false
    }
  })
  useEffect(preloadGoogle, [])
  // an error also counts after a page load: the redirect sign-in comes back to a fresh page (?auth_error, state/authRedirect.ts)
  const failed = !s.pending && (!!s.error || (tried && s.status === 'signed-out'))
  const signIn = () => {
    setTried(true)
    void sessionStore.signIn()
  }

  return (
    <main className={`sn-auth ${phone ? 'is-phone' : ''}`}>
      <AuthArt />
      <div className="sn-auth-panel">
        <div className="sn-auth-brand">
          <MaterialMusicMark size={32} />
          <span>Material Music</span>
        </div>
        <h1>{expired ? 'Your sign-in ran out' : 'Your music, from your own Drive'}</h1>
        <p className="sn-auth-sub">
          {expired
            ? 'Sign in with Google again to pick up where you left off. Downloaded music still plays.'
            : 'Material Music plays the albums you keep in Google Drive: your files, your tags, Hi-Res where you have it. Nothing to rent, nothing that disappears.'}
        </p>
        {failed && (
          <div className="sn-auth-alert" role="alert">
            <Icon name="error" />
            <div>
              <b>You weren’t signed in</b>
              <span>{s.error ?? 'The sign-in window closed before it finished. Try again, and allow access to Drive when it asks.'}</span>
            </div>
          </div>
        )}
        {!failed && signedOut && !expired && (
          <div className="sn-auth-alert is-info" role="status">
            <Icon name="logout" />
            <div>
              <b>You’re signed out</b>
              <span>This device forgot your library and downloads. Your music is still in your Drive.</span>
            </div>
          </div>
        )}
        <button type="button" className={`sn-auth-btn ${s.pending ? 'is-busy' : ''}`} disabled={s.pending} onClick={signIn}>
          {s.pending ? <span className="sn-dev-spin" /> : <Icon name="account_circle" />}
          {s.pending ? 'Waiting for your Google account…' : failed ? 'Try again' : expired ? 'Sign in again' : 'Continue with Google'}
        </button>
        {expired && (
          <button type="button" className="sn-btn sn-btn--text" onClick={() => void sessionStore.signIn({ switchAccount: true })} disabled={s.pending}>
            Use another account
          </button>
        )}
        <ul className="sn-auth-facts">
          <li>
            <Icon name="folder_open" />
            Material Music only reads its own folder in your Drive.
          </li>
          <li>
            <Icon name="edit_off" />
            It never changes your files. It only adds what you upload.
          </li>
          <li>
            <Icon name="lock" />
            Your library stays private to you.
          </li>
        </ul>
        <div className="sn-auth-foot">
          <a href={`${BASE}privacy.html`}>Privacy</a>
          <span>Material Music {APP_VERSION}</span>
        </div>
      </div>
    </main>
  )
}
