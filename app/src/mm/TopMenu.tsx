/**
 * The desktop's menu as one bar along the top (Settings, Appearance, Menu), in place of the sidebar and of the page's
 * own top row: back and forward, the five places, your playlists in a popup, search, upload, light / dark and you.
 * On an inner page that has been scrolled the places keep only their icons, and the page's name comes beside them.
 */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { DRAG_MIME } from '../actions/actions'
import { Mark, Sym, cx } from './kit'
import { useOutside } from './outside'
import { useHead } from './pageHead'
import { SearchField } from './Search'
import { AccountButton, Places, Playlists, ThemeButton, type MenuProps } from './Sidebar'
import { Arrows, HeadTitle } from './TopBar'
import { UploadButton } from './Upload'

export function TopMenu({ deep, ...menu }: MenuProps & { deep: boolean }) {
  const head = useHead()
  return (
    <header className={cx('side tbn', deep && head && 'dp')}>
      <span className="tbm">
        <Mark size={28} />
        <span className="tbw">Material Music</span>
      </span>
      <span className="tba">
        <Arrows />
      </span>
      <Places {...menu} tips />
      <PlaylistsButton active={menu.activePlaylist} />
      <HeadTitle deep={deep} />
      <span className="tbs" />
      <SearchField />
      <UploadButton />
      <span className="tbt">
        <ThemeButton />
      </span>
      <AccountButton />
    </header>
  )
}

/** how long a dragged song rests on the button before the popup opens */
const REST = 300

function PlaylistsButton({ active }: { active: string | null }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const wait = useRef(0)
  const close = () => setOpen(false)
  useOutside(open, (el) => !!box.current?.contains(el), close)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setOpen(false)
      button.current?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', key)
    window.addEventListener('hashchange', close)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('hashchange', close)
    }
  }, [open])
  useEffect(() => () => window.clearTimeout(wait.current), [])

  const rest = (e: DragEvent) => {
    if (open || wait.current || !e.dataTransfer.types.includes(DRAG_MIME)) return
    wait.current = window.setTimeout(() => {
      wait.current = 0
      setOpen(true)
      // opened by a drag: it goes when the drag ends, dropped on a playlist or not
      window.addEventListener('dragend', close, { once: true })
    }, REST)
  }
  const gone = (e: DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return
    window.clearTimeout(wait.current)
    wait.current = 0
  }
  return (
    <span className="tbp" ref={box}>
      <button ref={button} type="button" className="nv mm-take" data-fx="pop" title="Playlists" aria-label="Playlists" aria-expanded={open} aria-current={active ? 'page' : undefined} onClick={() => setOpen(!open)} onDragOver={rest} onDragLeave={gone}>
        <Sym name="queue_music" />
        <span className="nvl">Playlists</span>
        <svg className="tbc" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className="pill pop tpl" role="group" aria-label="Your playlists">
          <Playlists active={active} onPick={close} />
        </div>
      )}
    </span>
  )
}
