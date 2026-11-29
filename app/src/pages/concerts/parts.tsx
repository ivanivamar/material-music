/**
 * Concerts building blocks (DS ConcertsPage): the status pill, the calendar date block, the Tickets
 * button, the home-city search, the city + radius form and the location picker (a popover on desktop,
 * a sheet on the phone).
 */
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Icon } from '../../design/icons'
import { Button, IconButton, Sheet } from '../../components/ui'
import { concertsStore, RADII, searchCities, type City, type Radius } from '../../state/concerts'
import { dateParts, radiusHint, statusLook, type Show } from '../../state/concertViews'
import { artistHref, go } from '../../shell/routes'
import { openExternal } from '../releases/parts'

/** The credit Ticketmaster's API terms ask for wherever their concert data is shown (DS caption, muted). */
export function TicketmasterNote({ short }: { short?: boolean }) {
  return <p className="sn-cx-attrib">{short ? 'Ticket info from Ticketmaster' : 'Ticket info from Ticketmaster. Tickets open on their site.'}</p>
}

/** Opens the artist page (photo / name taps). */
export const openArtist = (id: string) => (e?: MouseEvent) => {
  e?.stopPropagation()
  e?.preventDefault()
  go(artistHref(id))
}

/* ── Status ─────────────────────────────────────────── */

const TONE: Record<Show['status'], 'ok' | 'line' | 'warn' | 'off'> = {
  onsale: 'ok',
  presale: 'ok',
  resched: 'ok',
  notyet: 'line',
  soldout: 'line',
  postponed: 'warn',
  cancelled: 'off',
  mine: 'line',
}

export function StatusChip({ show, solid, onClick }: { show: Show; solid?: boolean; onClick?: (e: MouseEvent) => void }) {
  const look = statusLook(show)
  const cls = `sn-cx-status is-${TONE[show.status]} ${solid ? 'is-solid' : ''}`
  const body = (
    <>
      <Icon name={look.icon} />
      {look.label}
    </>
  )
  if (onClick)
    return (
      <button type="button" className={cls} onClick={onClick} title="Edit this show">
        {body}
      </button>
    )
  return <span className={cls}>{body}</span>
}

/* ── Date ───────────────────────────────────────────── */

export function DateBlock({ show, className }: { show: Pick<Show, 'date' | 'end' | 'status'>; className?: string }) {
  const p = dateParts(show)
  return (
    <div className={`sn-cx-date ${show.status === 'cancelled' ? 'is-off' : ''} ${className ?? ''}`}>
      <span className="m">{p.mon}</span>
      <span className="d">{p.day}</span>
      <span className="w">{p.dow}</span>
    </div>
  )
}

/* ── Tickets ────────────────────────────────────────── */

export function ticketsOf(show: Show): string | null {
  return statusLook(show).tk === 'none' || !show.url ? null : show.url
}

/** Tickets: a pill on posters, a filled icon button on cards; muted "See the show" when it can't be bought. */
export function Tickets({ show, pill, small }: { show: Show; pill?: boolean; small?: boolean }) {
  const url = ticketsOf(show)
  if (!url) return null
  const open = (e: MouseEvent) => {
    e.stopPropagation()
    openExternal(url)
  }
  if (show.status === 'mine') return <IconButton icon="link" label="Ticket link" variant="outlined" onClick={open} />
  if (!statusLook(show).buy) return <IconButton icon="open_in_new" label="See the show" bare onClick={open} />
  if (pill)
    return (
      <Button variant="primary" size={small ? 'sm' : undefined} endIcon="open_in_new" onClick={open}>
        Tickets
      </Button>
    )
  return <IconButton icon="confirmation_number" label="Tickets" variant="filled" onClick={open} />
}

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

/* ── City + radius ──────────────────────────────────── */

export function Radii({ value, onChange }: { value: Radius; onChange: (r: Radius) => void }) {
  return (
    <div className="sn-cx-radii" role="group" aria-label="Distance">
      {RADII.map((r) => (
        <button key={r} type="button" className={`sn-cx-radius ${r === value ? 'is-on' : ''}`} aria-pressed={r === value} onClick={() => onChange(r)}>
          {r} km
        </button>
      ))}
    </div>
  )
}

/** Home city (searched, no GPS) and how far you'd go. */
export function PlaceForm({ city, onCity, radius, onRadius, autoFocus }: { city: City | null; onCity: (c: City) => void; radius: Radius; onRadius: (r: Radius) => void; autoFocus?: boolean }) {
  return (
    <div className="sn-cx-placeform">
      <div className="sn-cx-field">
        <span className="sn-cx-label">Home city</span>
        <CitySearch value={city} onPick={onCity} autoFocus={autoFocus} />
      </div>
      <div className="sn-cx-field">
        <span className="sn-cx-label">How far would you go?</span>
        <Radii value={radius} onChange={onRadius} />
        <span className="sn-cx-hint">{radiusHint(radius)}</span>
      </div>
      <span className="sn-cx-hint">
        <Icon name="gps_off" />
        No GPS. Shows are matched to this city and checked once a day.
      </span>
    </div>
  )
}

/* ── Location picker ────────────────────────────────── */

export function LocationPicker({ home, radius, phone, onClose }: { home: City | null; radius: Radius; phone: boolean; onClose: () => void }) {
  const form = <PlaceForm city={home} onCity={(c) => concertsStore.setHome(c)} radius={radius} onRadius={(r) => concertsStore.setRadius(r)} />
  if (phone) return <LocationSheet onClose={onClose}>{form}</LocationSheet>
  return <LocationPop onClose={onClose}>{form}</LocationPop>
}

/** Phone: the kit Sheet. It slides out before the owner unmounts it. */
function LocationSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  const close = () => {
    setOpen(false)
    window.setTimeout(onClose, 320)
  }
  return (
    <Sheet open={open} onClose={close} label="Location" title="Location" closeButton={false}>
      <div className="sn-cx-sheetbody">
        {children}
        <Button variant="primary" onClick={close}>
          Done
        </Button>
      </div>
    </Sheet>
  )
}

function LocationPop({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // click outside / Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node
      if (ref.current?.contains(el) || (el as HTMLElement).closest?.('.sn-cx-loc')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [onClose])
  return (
    <div className="sn-cx-pop" role="dialog" aria-label="Location" ref={ref}>
      {children}
      <div className="sn-cx-pop-foot">
        <Button variant="primary" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  )
}
