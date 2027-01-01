/** The top row of the page beside the sidebar: back and forward, search, and upload with its state. With the menu as a top bar, TopMenu.tsx takes its place. */
import { back, canGoBack, href } from '../shell/routes'
import { Ib, Sym, sx } from './kit'
import { SearchField } from './Search'
import { headPlay, useHead } from './pageHead'
import { UploadButton } from './Upload'

const canForward = () => (window as unknown as { navigation?: { canGoForward: boolean } }).navigation?.canGoForward ?? true

export function Arrows() {
  const tone = (on: boolean) => ({ color: on ? 'var(--ink)' : 'var(--rest)' })
  return (
    <>
      <Ib label="Back" icon="chevron_left" fx="prev" onClick={() => canGoBack() && back(href('home'))} style={tone(canGoBack())} />
      <Ib label="Forward" icon="chevron_right" fx="next" onClick={() => window.history.forward()} style={tone(canForward())} />
    </>
  )
}

/** The open page's play button and name, once its own have scrolled away. */
export function HeadTitle({ deep }: { deep: boolean }) {
  const head = useHead()
  if (!deep || !head) return null
  return (
    <span className="in" style={sx('margin-left: 14px; display: flex; align-items: center; gap: 14px; font-size: 20px')}>
      {head.onPlay && (
        <button type="button" className="play" onClick={headPlay} aria-label={`${head.icon ? 'Shuffle' : head.playing ? 'Pause' : 'Play'} ${head.title}`} style={sx('flex: none; width: 44px; height: 44px; padding: 0; border-radius: 22px; background: var(--circle); color: var(--on); display: grid; place-items: center')}>
          <Sym name={head.icon ?? (head.playing ? 'pause-fill' : 'play_arrow-fill')} />
        </button>
      )}
      <span className="el dkt">
        <span className="mm-1">{head.title}</span>
      </span>
    </span>
  )
}

export function TopBar({ deep }: { deep: boolean }) {
  return (
    <header style={sx('position: relative; z-index: 2; flex: none; height: 76px; padding: 0 24px; display: flex; align-items: center; gap: 2px')}>
      <Arrows />
      <HeadTitle deep={deep} />
      <span style={{ flex: 1 }} />
      <SearchField />
      <UploadButton />
    </header>
  )
}
