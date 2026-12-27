/** Where: the home city and how far you'd go. Cities with shows come first; typing finds any other. */
import { useEffect, useMemo, useState } from 'react'
import { RADII, concertsStore, kmBetween, searchCities, type City } from '../state/concerts'
import type { Show } from '../state/concertViews'
import { fold } from '../state/search'
import { Ib, Sym, cx, sx } from './kit'
import { Popup } from './Popup'

const showsN = (n: number) => (n ? `${n} ${n === 1 ? 'show' : 'shows'}` : 'No shows')
const same = (a: City | null, b: City) => !!a && a.name === b.name && Math.abs(a.lat - b.lat) < 0.3 && Math.abs(a.lon - b.lon) < 0.3

export function Where({ home, radius, shows, onClose }: { home: City | null; radius: number; shows: Show[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ q: string; list: City[]; failed?: boolean } | null>(null)
  const w = q.trim()
  useEffect(() => {
    if (w.length < 2) return
    const ctl = new AbortController()
    const t = window.setTimeout(() => {
      searchCities(w, ctl.signal)
        .then((list) => setFound({ q: w, list }))
        .catch(() => !ctl.signal.aborted && setFound({ q: w, list: [], failed: true }))
    }, 250)
    return () => {
      ctl.abort()
      window.clearTimeout(t)
    }
  }, [w])

  const at = useMemo(() => shows.flatMap((s) => (s.ev?.venue.lat != null && s.ev.venue.lon != null ? [{ name: s.ev.venue.city, country: s.ev.venue.country, cc: s.ev.venue.cc, lat: s.ev.venue.lat, lon: s.ev.venue.lon }] : [])), [shows])
  const near = (c: City) => at.filter((x) => kmBetween(c, x) <= radius).length
  // the cities your artists play, busiest first
  const known = useMemo(() => {
    const out = new Map<string, City & { n: number }>()
    for (const x of at) {
      const k = `${x.name}|${x.cc}`
      const hit = out.get(k)
      if (hit) hit.n++
      else out.set(k, { ...x, n: 1 })
    }
    return [...out.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  }, [at])

  const f = fold(w)
  const mine = known.filter((c) => !same(home, c) && (!w || fold(c.name).includes(f)))
  const list: City[] = [...(home && (!w || fold(home.name).includes(f)) ? [home] : []), ...mine.slice(0, w ? 4 : 12)]
  if (w && found?.q === w) for (const c of found.list) if (!list.some((x) => same(x, c))) list.push(c)
  const none = !list.length && (w.length < 2 || found?.q === w)
  const pick = (c: City) => {
    concertsStore.setHome({ name: c.name, country: c.country, cc: c.cc, ...(c.admin ? { admin: c.admin } : null), lat: c.lat, lon: c.lon })
    setQ('')
    if (!home) onClose()
  }

  return (
    <Popup label="Where" onClose={onClose} style={{ zIndex: 4, top: 206, right: 'max(56px, calc(50% - 750px))', bottom: 'auto', width: 440, height: 'auto', maxHeight: 'min(640px, calc(100% - 340px))', transformOrigin: '80% 0' }}>
      <header style={sx('display: flex; align-items: center; padding: 14px 14px 0 26px')}>
        <h2 style={sx('flex: 1; margin: 0; font-size: 22px; font-weight: 400')}>Where</h2>
        <Ib label="Close" icon="close" onClick={onClose} />
      </header>
      <div role="group" aria-label="Distance" className="grs">
        {RADII.map((r) => (
          <button key={r} type="button" className="chip" aria-pressed={r === radius} onClick={() => concertsStore.setRadius(r)}>
            {r} km
          </button>
        ))}
      </div>
      <label className="mm-find" style={{ margin: '14px 16px 0' }}>
        <Sym name="search" size={22} />
        <span className="vh">Find a city</span>
        <input data-first={home ? undefined : true} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a city" autoComplete="off" />
      </label>
      <div className="gcs" role="listbox" aria-label="Cities">
        {list.map((c) => {
          const on = same(home, c)
          return (
            <button key={`${c.name}${c.lat}`} type="button" className={cx('nv', on && 'on')} role="option" aria-selected={on} onClick={() => pick(c)}>
              <span className="mm-1" style={{ flex: 1, minWidth: 0 }}>
                {c.name}
                {w && <span className="ss"> {[c.admin, c.country].filter((x) => x && x !== c.name).join(', ')}</span>}
              </span>
              <span className="ss">{showsN(near(c))}</span>
              {on && <Sym name="check" size={22} />}
            </button>
          )
        })}
        {none && <p style={sx('margin: 18px 16px; color: var(--q)')}>{found?.failed ? 'Couldn’t search. Check your connection.' : w ? 'No city with that name.' : 'Write the name of your city.'}</p>}
      </div>
    </Popup>
  )
}
