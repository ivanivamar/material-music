/**
 * Desktop top bar (DS Topbar): back / forward, the search field (recent searches and quick jumps under it
 * while it's focused and empty; typing shows the results page), the Upload pill and the account button.
 * Transparent over the page's ambience, blurred once the page scrolls.
 */
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../design/icons'
import { IconButton } from '../components/ui'
import { AccountButton, AccountMenu } from '../pages/AccountMenu'
import { searchStore, showResults, useSearch } from '../state/search'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { canGoBack, go, href, playlistHref } from './routes'
import { LIKED_ID } from '../state/playlists'
import { askStore } from '../ask/askStore'

export function Topbar({ scrolled, onUpload }: { scrolled: boolean; onUpload: boolean }) {
  const ui = useNowPlayingUi()
  const endRef = useRef<HTMLDivElement>(null)

  // the account popover closes on Escape or a click outside it
  useEffect(() => {
    if (!ui.account) return
    const away = (e: MouseEvent) => {
      if (!endRef.current?.contains(e.target as Node)) nowPlayingStore.setAccount(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && nowPlayingStore.setAccount(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [ui.account])

  return (
    <header className={`sn-topbar ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="sn-topbar-left">
        <IconButton icon="arrow_back" label="Back" bare={!canGoBack()} onClick={() => history.back()} />
        <IconButton icon="arrow_forward" label="Forward" bare onClick={() => history.forward()} />
      </div>
      <TopSearch />
      <div className="sn-topbar-end" ref={endRef}>
        <a href={href('upload')} className={`sn-topbar-upload ${onUpload ? 'is-on' : ''}`} aria-label="Upload" title="Upload music" aria-current={onUpload ? 'page' : undefined}>
          <Icon name="upload" />
          <span>Upload</span>
        </a>
        <AccountButton />
        {ui.account && (
          <div className="sn-acct-pop">
            <AccountMenu />
          </div>
        )}
      </div>
    </header>
  )
}

/** The search field and, while it's focused and empty, Recent and Jump to. */
export function TopSearch({ phone, autoFocus }: { phone?: boolean; autoFocus?: boolean }) {
  const s = useSearch()
  const input = useRef<HTMLInputElement>(null)
  const [focus, setFocus] = useState(false)

  // / or Ctrl+K (AppShell) asks the field to take focus
  useEffect(() => {
    if (searchStore.takeFocus() || autoFocus) input.current?.focus()
  }, [s.focusTick, autoFocus])

  const jumps: [string, string, number, () => void][] = [
    ['favorite', 'Liked songs', 330, () => go(playlistHref(LIKED_ID))],
    ['new_releases', 'New releases', 200, () => go(href('new'))],
    ['auto_awesome', 'Start DJ', 290, () => askStore.openDj()],
  ]
  const run = (q: string) => {
    showResults(q)
    searchStore.remember(q)
    input.current?.blur()
  }

  return (
    <div
      className="sn-topbar-search"
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocus(false)
      }}
    >
      <label className={`sn-search ${focus ? 'is-focused' : ''}`}>
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={s.query}
          placeholder={phone ? 'Search your library' : 'Search songs, albums and artists'}
          aria-label="Search"
          onChange={(e) => showResults(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') searchStore.remember(s.query)
            if (e.key === 'Escape') {
              if (s.query) showResults('')
              else e.currentTarget.blur()
            }
          }}
        />
        {s.query ? <IconButton icon="close" label="Clear" size="sm" onClick={() => (showResults(''), input.current?.focus())} /> : !phone && <kbd>/</kbd>}
      </label>
      {focus && !s.query && (
        <div className="sn-search-dd" role="group" aria-label="Search suggestions" onMouseDown={(e) => e.preventDefault()}>
          <div className="sn-search-dd-head">
            <span>Recent</span>
            {s.recent.length > 0 && (
              <button type="button" className="sn-link-btn" onClick={() => searchStore.clearRecent()}>
                Clear all
              </button>
            )}
          </div>
          {s.recent.length ? (
            s.recent.map((q) => (
              <div key={q} className="sn-search-dd-row" role="button" tabIndex={0} onClick={() => run(q)} onKeyDown={(e) => e.key === 'Enter' && run(q)}>
                <Icon name="history" />
                <span className="t">{q}</span>
                <IconButton
                  icon="close"
                  label={`Remove ${q}`}
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    searchStore.forget(q)
                  }}
                />
              </div>
            ))
          ) : (
            <div className="sn-search-dd-none">Your searches will show up here.</div>
          )}
          <div className="sn-search-dd-sep" />
          <div className="sn-search-dd-head">
            <span>Jump to</span>
          </div>
          {jumps.map(([icon, label, hue, act]) => (
            <div
              key={label}
              className="sn-search-dd-row sn-search-dd-jump"
              role="button"
              tabIndex={0}
              style={{ '--jh': hue } as React.CSSProperties}
              onClick={() => {
                input.current?.blur()
                act()
              }}
            >
              <span className="ic">
                <Icon name={icon} filled />
              </span>
              <span className="t">{label}</span>
            </div>
          ))}
          <div className="sn-search-dd-help">Matches titles, artists and albums. Esc clears.</div>
        </div>
      )}
    </div>
  )
}
