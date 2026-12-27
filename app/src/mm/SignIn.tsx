/**
 * Sign in. No covers exist before it, so the logo is the picture: its bars play and the light rises while
 * Google is asked. States: idle, waiting, didn't finish, signed out, and the session that ran out.
 */
import { useEffect, useState } from 'react'
import { preloadGoogle, sessionStore, SIGNED_OUT_KEY, useSession } from '../state/session'
import { Sym, cx } from './kit'
import { Logo, StartPage } from './Start'

const signedOutJustNow = () => {
  try {
    const v = sessionStorage.getItem(SIGNED_OUT_KEY) === '1'
    sessionStorage.removeItem(SIGNED_OUT_KEY)
    return v
  } catch {
    return false
  }
}

export function SignIn({ expired = false }: { expired?: boolean }) {
  const s = useSession()
  const [tried, setTried] = useState(false)
  const [out, setOut] = useState(false)
  useEffect(() => {
    if (signedOutJustNow()) setOut(true)
    preloadGoogle()
  }, [])
  // an error also counts after a page load: the redirect sign-in comes back to a fresh page (state/authRedirect.ts)
  const failed = !s.pending && (!!s.error || tried)
  const signIn = (switchAccount?: boolean) => {
    setTried(true)
    void sessionStore.signIn({ switchAccount })
  }
  const note = failed
    ? `You weren’t signed in. ${s.error ?? 'Try again, and allow access to Drive when Google asks.'}`
    : out && !expired && !s.pending
      ? 'You’re signed out. This device forgot your library, but your music is still in your Drive.'
      : null
  return (
    <StartPage rise={s.pending}>
      <main className="sig">
        <div className="lgw">
          <Logo size={190} run={s.pending} className="big" />
        </div>
        <h1>{expired ? 'Your sign-in ran out' : 'Your music, from your own Drive'}</h1>
        <p className="sub">{expired ? 'Sign in again to pick up where you left off. Downloaded music still plays.' : 'Material Music plays the albums you keep in Google Drive.'}</p>
        {note && (
          <div className={cx('sms', failed && 'bad')} role={failed ? 'alert' : 'status'}>
            <Sym name={failed ? 'error-fill' : 'logout'} />
            <span>{note}</span>
          </div>
        )}
        <div className="sact">
          {s.pending ? (
            <>
              <button type="button" className="chip go1 nx" disabled aria-live="polite">
                Waiting for your Google account
              </button>
              <button type="button" className="chip go2" onClick={() => sessionStore.cancelSignIn()}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" className="chip lead go1" onClick={() => signIn()}>
                <Sym name="account_circle" size={28} />
                {failed ? 'Try again' : expired ? 'Sign in again' : 'Continue with Google'}
              </button>
              {expired && (
                <button type="button" className="chip go2" onClick={() => signIn(true)}>
                  Use another account
                </button>
              )}
            </>
          )}
        </div>
        {!expired && (
          <ul className="prm">
            <li>
              <Sym name="folder_open" size={22} />
              Only reads its own folder in your Drive
            </li>
            <li>
              <Sym name="edit_off" size={22} />
              Never changes your files
            </li>
            <li>
              <Sym name="lock" size={22} />
              Your library stays private to you
            </li>
          </ul>
        )}
      </main>
      <footer className="sft">
        <a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy</a>
      </footer>
    </StartPage>
  )
}
