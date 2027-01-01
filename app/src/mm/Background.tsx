/** The background behind every page of the desktop, as chosen in Settings (Appearance) or on the first run. */
import type { CSSProperties } from 'react'
import { useCover } from '../lib/covers'
import { useLibrary } from '../state/library'
import { usePlayer } from '../state/player'
import { settingsStore, useSettings, type BackgroundSetting } from '../state/settings'
import { Dots } from './Dots'
import { Flow } from './Flow'
import { coloursOf } from './flowColours'
import { useGlow } from './kit'
import { LookChoice } from './LookChoice'
import { useTheme } from './theme'

/** `col`: the colour of the cover that plays */
export function Background({ dark, col, playing }: { dark: boolean; col: string | null; playing: boolean }) {
  const { background } = useSettings()
  if (background === 'flow' || background === 'cover') return <Flow dark={dark} cover={background === 'cover' ? col : null} playing={playing} />
  return <Dots dark={dark} />
}

const OPTIONS: { value: BackgroundSetting; label: string }[] = [
  { value: 'dots', label: 'Dots' },
  { value: 'flow', label: 'Flow' },
  { value: 'cover', label: 'Flow, cover’s colour' },
]

/** The colours of the light, for a small picture of it. */
function lights(col: string | null, dark: boolean): CSSProperties {
  const c = coloursOf(col, dark).map((v) => Math.round(v * 255))
  return { ['--c1' as string]: `rgb(${c.slice(0, 3)})`, ['--c2' as string]: `rgb(${c.slice(3, 6)})`, ['--c3' as string]: `rgb(${c.slice(6)})` }
}

/** The choice: a small page for each, with its background. `col`: the cover's colour for the last one */
export function BackgroundChoice({ col }: { col: string | null }) {
  const { background } = useSettings()
  const dark = useTheme() === 'dark'
  return (
    <LookChoice
      label="Background"
      value={background}
      options={OPTIONS.map((o) => ({ ...o, look: o.value === 'dots' ? 'bgd' : 'bgf', style: o.value === 'dots' ? undefined : lights(o.value === 'cover' ? col : null, dark) }))}
      onChange={(v) => settingsStore.set('background', v)}
    />
  )
}

/** The same with the colour of the cover that plays. */
export function BackgroundRow() {
  const c = useLibrary().data
  const p = usePlayer()
  const track = c?.tracks[p.queue[p.index]]
  const col = useGlow(useCover(track ? c!.albums[track.albumId]?.cover : null))
  return <BackgroundChoice col={track ? col : null} />
}
