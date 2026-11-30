/**
 * Desktop top bar (DS Topbar): back / forward, the search field (recent searches and quick jumps under it
 * while it's focused and empty; typing shows the results page), the Upload pill and the account button.
 * Transparent over the page's ambience, blurred once the page scrolls.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon, type IconName } from '../design/icons'
import { Art, IconButton, artistArt, type ArtProps } from '../components/ui'
import { AccountButton, AccountMenu } from '../pages/AccountMenu'
import { highlight, onSearch, queryTokens, search, searchStore, showResults, useSearch } from '../state/search'
import { useLibrary } from '../state/library'
import { usePlaylists } from '../state/playlists'
import { playTracks } from '../pages/search/results'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { albumHref, artistHref, back, canGoBack, go, href, playlistHref } from './routes'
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
/**
 * The search field. Phone (its own search page): results follow the typing. Desktop:
 * - empty and focused: recent searches and jump-to;
 * - typing: suggestions under the field (a short pause after the last key), the field squared off
 *   only while that list is open;
 * - Enter or "See all": the results page for the text (`#/search?q=…`), the list closes; Enter on the results
 *   page runs the search again even with the same text; ↑ / ↓ move through the list, Enter opens the pick;
 * - Esc closes the list (a second Esc leaves the field); ✕ clears it, and leaves the results page.
 */
export function TopSearch({ phone, autoFocus }: { phone?: boolean; autoFocus?: boolean }) {
  const s = useSearch()
  const { data } = useLibrary()
  const { list: playlists } = usePlaylists()
  const input = useRef<HTMLInputElement>(null)
  const [focus, setFocus] = useState(false)
  const [text, setText] = useState(s.query)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [typed, setTyped] = useState('')

  // the committed query changed elsewhere (a recent search, the address): show it
  useEffect(() => setText(phone || onSearch() ? s.query : ''), [s.query, phone])
  // desktop: the field shows the search only on the results page (empty elsewhere, as on the boards)
  useEffect(() => {
    if (phone) return
    const sync = () => {
      if (document.activeElement === input.current) return
      setText(onSearch() ? searchStore.get().query : '')
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [phone])
  // / or Ctrl+K (AppShell) asks the field to take focus
  useEffect(() => {
    if (searchStore.takeFocus() || autoFocus) input.current?.focus()
  }, [s.focusTick, autoFocus])
  // suggestions follow the text after a short pause
  useEffect(() => {
    const id = window.setTimeout(() => setTyped(text), 150)
    return () => window.clearTimeout(id)
  }, [text])

  const jumps: [string, string, number, () => void][] = [
    ['favorite', 'Liked songs', 330, () => go(playlistHref(LIKED_ID))],
    ['new_releases', 'New releases', 200, () => go(href('new'))],
    ['auto_awesome', 'Start DJ', 290, () => askStore.openDj()],
  ]
  const commit = (q: string) => {
    setText(q)
    setOpen(false)
    setActive(-1)
    if (!q.trim()) return
    searchStore.remember(q)
    showResults(q, true)
  }

  // the suggestion rows (desktop, while typing): a few artists, albums, playlists and songs, then See all
  const sugg = useMemo(() => {
    if (phone || !data || !typed.trim()) return []
    const r = search(data, typed, playlists)
    type Row = { key: string; icon: string; art?: ArtProps; title: string; sub: string; act: () => void }
    const rows: Row[] = [
      ...r.artists.slice(0, 2).map((h): Row => ({ key: `ar${h.item.id}`, icon: 'person', art: artistArt(h.item), title: h.item.name, sub: 'Artist', act: () => go(artistHref(h.item.id)) })),
      ...r.albums.slice(0, 3).map((h): Row => ({ key: `al${h.item.id}`, icon: 'album', art: { fileId: h.item.cover }, title: h.item.title, sub: `Album · ${h.item.artist}`, act: () => go(albumHref(h.item.id)) })),
      ...r.playlists.slice(0, 2).map((h): Row => ({ key: `pl${h.item.id}`, icon: 'queue_music', title: h.item.name, sub: 'Playlist', act: () => go(playlistHref(h.item.id)) })),
      ...r.tracks.slice(0, 4).map((h): Row => ({ key: `tr${h.item.id}`, icon: 'music_note', art: { fileId: data.albums[h.item.albumId]?.cover }, title: h.item.title, sub: `Song · ${h.item.artist}`, act: () => playTracks([h.item.id], 0, typed) })),
    ]
    return rows.map((x) => ({ ...x, act: () => (searchStore.remember(typed), setOpen(false), input.current?.blur(), x.act()) })).concat([{ key: 'all', icon: 'search', title: `See all results for ‘${typed.trim()}’`, sub: `${r.total} ${r.total === 1 ? 'result' : 'results'}`, act: () => commit(typed) }])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, data, typed, playlists])

  const showRecent = focus && !text.trim()
  const showSugg = !phone && focus && open && !!text.trim() && sugg.length > 0
  const rows: (() => void)[] = showSugg ? sugg.map((x) => x.act) : showRecent && !phone ? s.recent.map((q) => () => commit(q)) : []

  return (
    <div
      className="sn-topbar-search"
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setFocus(false)
          setOpen(false)
          setActive(-1)
        }
      }}
    >
      <label className={`sn-search ${focus ? 'is-focused' : ''}`}>
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={text}
          placeholder={phone ? 'Search your library' : 'Search songs, albums and artists'}
          aria-label="Search"
          role="combobox"
          aria-expanded={showSugg || (showRecent && !phone)}
          aria-autocomplete="list"
          onChange={(e) => {
            const v = e.target.value
            setText(v)
            setActive(-1)
            if (phone) showResults(v)
            else setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (!rows.length) return
              e.preventDefault()
              setOpen(true)
              setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % rows.length : a <= 0 ? rows.length - 1 : a - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (active >= 0 && rows[active]) rows[active]()
              else commit(text)
            } else if (e.key === 'Escape') {
              if (showSugg || active >= 0) {
                setOpen(false)
                setActive(-1)
              } else e.currentTarget.blur()
            }
          }}
        />
        {text ? (
          <IconButton
            icon="close"
            label="Clear"
            size="sm"
            onClick={() => {
              setText('')
              setOpen(false)
              searchStore.setQuery('')
              if (onSearch() && !phone) back(href('home'))
              input.current?.focus()
            }}
          />
        ) : (
          !phone && <kbd>/</kbd>
        )}
      </label>
      {showSugg && (
        <div className="sn-search-dd" role="listbox" aria-label="Suggestions" onMouseDown={(e) => e.preventDefault()}>
          {sugg.map((x, k) => (
            <div key={x.key} className={`sn-search-dd-row ${x.key === 'all' ? 'sn-search-dd-all' : ''} ${k === active ? 'is-hover' : ''}`} role="option" aria-selected={k === active} onClick={x.act} onMouseEnter={() => setActive(k)}>
              {x.art ? <Art {...x.art} placeholder={x.icon as IconName} /> : <Icon name={x.icon as IconName} />}
              <span className="t">
                <Highlight text={x.title} query={x.key === 'all' ? '' : typed} />
              </span>
              <span className="sn-t-caption sn-t-faint">{x.sub}</span>
            </div>
          ))}
        </div>
      )}
      {showRecent && !phone && (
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
            s.recent.map((q, k) => (
              <div key={q} className={`sn-search-dd-row ${k === active ? 'is-hover' : ''}`} role="button" tabIndex={-1} onClick={() => commit(q)} onMouseEnter={() => setActive(k)}>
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
              tabIndex={-1}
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
          <div className="sn-search-dd-help">Enter searches · ↑ ↓ to pick · Esc closes</div>
        </div>
      )}
    </div>
  )
}

/** The text with the query's matches marked (state/search.ts highlight). */
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>
  return (
    <>
      {highlight(text, queryTokens(query)).map((p, i) => (p.hit ? <mark key={i} className="sn-hl">{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </>
  )
}
