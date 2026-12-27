/** The home city field in Settings. */
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../design/icons'
import { searchCities, type City } from '../../state/concerts'

/* ── City search ────────────────────────────────────── */

/** Home city field: typing searches Open-Meteo and lists matches under the field. */
export function CitySearch({ value, onPick, autoFocus, placeholder = 'City, e.g. Barcelona' }: { value: City | null; onPick: (c: City) => void; autoFocus?: boolean; placeholder?: string }) {
  const [q, setQ] = useState(value?.name ?? '')
  const [focus, setFocus] = useState(false)
  const [hits, setHits] = useState<City[] | null>(null)
  const [err, setErr] = useState(false)
  const [sel, setSel] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => setQ(value?.name ?? ''), [value?.name, value?.lat])
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true })
  }, [autoFocus])
  const typed = q.trim() !== (value?.name ?? '') && q.trim().length >= 2
  useEffect(() => {
    if (!typed) {
      setHits(null)
      return
    }
    const ctl = new AbortController()
    const t = window.setTimeout(() => {
      searchCities(q, ctl.signal)
        .then((h) => {
          setHits(h)
          setErr(false)
          setSel(0)
        })
        .catch((e) => {
          if ((e as Error).name !== 'AbortError') {
            setHits([])
            setErr(true)
          }
        })
    }, 250)
    return () => {
      ctl.abort()
      window.clearTimeout(t)
    }
  }, [q, typed])
  const pick = (c: City) => {
    onPick(c)
    setQ(c.name)
    setHits(null)
    ref.current?.blur()
  }
  const open = focus && typed && hits !== null
  return (
    <div className="sn-cx-pick" onClick={(e) => e.stopPropagation()}>
      <span className="sn-cx-city">
        <Icon name="location_city" />
        <input
          ref={ref}
          value={q}
          placeholder={placeholder}
          onChange={(e) => setQ(e.target.value)}
          onFocus={(e) => {
            setFocus(true)
            e.target.select()
          }}
          onBlur={() => window.setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => {
            if (!hits?.length) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((s) => Math.min(hits.length - 1, s + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((s) => Math.max(0, s - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              pick(hits[sel])
            }
          }}
          aria-label="Home city"
          autoComplete="off"
          spellCheck={false}
        />
        {value && !typed && <span className="sn-t-caption sn-t-faint">{value.country}</span>}
      </span>
      {open && (
        <div className="sn-cx-hits" role="listbox">
          {hits!.map((c, i) => (
            <button key={`${c.lat},${c.lon}`} type="button" role="option" aria-selected={i === sel} className={`sn-cx-hit ${i === sel ? 'is-sel' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
              <Icon name="location_on" />
              <span>{c.name}</span>
              <span className="sn-t-caption sn-t-faint">{[c.admin, c.country].filter(Boolean).join(', ')}</span>
            </button>
          ))}
          {!hits!.length && <div className="sn-cx-hint">{err ? 'Couldn’t search cities. Check your connection.' : 'No city by that name.'}</div>}
        </div>
      )}
    </div>
  )
}
