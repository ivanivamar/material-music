/** A choice about looks, shown as small pictures of the app instead of words: the background and where the menu is. */
import type { CSSProperties } from 'react'
import { settingsStore, useSettings, type MenuSetting } from '../state/settings'
import { cx } from './kit'

export interface LookOption<T extends string> {
  value: T
  label: string
  /** the class that draws its picture (styles/mm-home.css, mm-top.css) */
  look: string
  style?: CSSProperties
}

export function LookChoice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: LookOption<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="bgo" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          <span className={cx('bgp', o.look)} style={o.style} aria-hidden="true">
            <i />
          </span>
          {o.label}
        </button>
      ))}
    </div>
  )
}

const MENUS: LookOption<MenuSetting>[] = [
  { value: 'side', label: 'Sidebar', look: 'tnside' },
  { value: 'top', label: 'Top bar', look: 'tntop' },
]

/** Where the desktop's menu is: the sidebar or the top bar. */
export function MenuChoice() {
  const { menu } = useSettings()
  return <LookChoice label="Menu" value={menu} options={MENUS} onChange={(v) => settingsStore.set('menu', v)} />
}
