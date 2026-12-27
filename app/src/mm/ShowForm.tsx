/** Add a show yourself, or edit one: the artists in bill order, when, where and a ticket link. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useToast } from '../components/ui'
import { inLibrary, searchDzArtists, type DzArtistHit } from '../lib/deezer'
import { resolveArtists, sameArtist } from '../state/concertDoc'
import { concertsStore, isoDay, type ManualShow, type ShowArtist } from '../state/concerts'
import { artistMatches } from '../state/concertViews'
import type { Catalogue } from '../state/library'
import { useIsPhone } from '../state/viewport'
import { Field } from './Field'
import { Ib, Sym, Thumb, sx, type Pic } from './kit'
import { artPic } from './pics'
import { Popup } from './Popup'

/** An artist's picture; null = none, show the initial. */
export function actPic(c: Catalogue, a: ShowArtist): Pic | null {
  if (a.id && c.artists[a.id]) return { ...artPic(c, c.artists[a.id]), icon: 'artist' }
  return a.img ? { src: a.img, icon: 'artist' } : null
}
export const whoText = (list: ShowArtist[]) => list.map((a) => a.name).join(', ')

export function ShowForm({ c, show, city, onClose }: { c: Catalogue; show?: ManualShow; city: string; onClose: () => void }) {
  const toast = useToast()
  const phone = useIsPhone()
  const [acts, setActs] = useState<ShowArtist[]>(() => (show ? resolveArtists(c, show.artists) : []))
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [f, setF] = useState({ date: show?.date ?? '', time: show?.time ?? '', venue: show?.venue ?? '', city: show?.city ?? city, link: show?.link ?? '' })
  const [err, setErr] = useState<{ at: 'artist' | 'date' | 'venue'; text: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const typed = q.trim().replace(/\s+/g, ' ')

  // artists from outside the library come from Deezer, with their photo
  const [dz, setDz] = useState<{ q: string; hits: DzArtistHit[] }>({ q: '', hits: [] })
  useEffect(() => {
    if (typed.length < 2) return
    const ctl = new AbortController()
    const t = window.setTimeout(() => {
      searchDzArtists(typed, ctl.signal)
        .then((hits) => setDz({ q: typed, hits }))
        .catch(() => !ctl.signal.aborted && setDz({ q: typed, hits: [] }))
    }, 300)
    return () => {
      ctl.abort()
      window.clearTimeout(t)
    }
  }, [typed])
  const hits = useMemo<ShowArtist[]>(() => {
    if (!typed) return []
    const free = (a: ShowArtist) => !acts.some((x) => sameArtist(x, a))
    const lib = artistMatches(c, typed, 4 + acts.length)
      .map((a): ShowArtist => ({ id: a.id, name: a.name }))
      .filter(free)
      .slice(0, 4)
    const out = (dz.q === typed ? dz.hits : [])
      .filter((a) => !inLibrary(c, a))
      .map((a): ShowArtist => ({ name: a.name, dz: a.id, img: a.picture ?? undefined }))
      .filter(free)
      .slice(0, 5 - Math.min(4, lib.length))
    const list = [...lib, ...out]
    const own = { name: typed }
    return free(own) && !list.some((a) => sameArtist(a, own)) ? [...list, own] : list
  }, [c, typed, dz, acts])
  const at = Math.min(sel, Math.max(0, hits.length - 1))

  const patch = (p: Partial<typeof f>) => (setErr(null), setF((x) => ({ ...x, ...p })))
  const add = (a: ShowArtist) => {
    setErr(null)
    setActs([...acts, a])
    setQ('')
    setSel(0)
    input.current?.focus()
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    // a name still in the field counts too
    const own = typed ? (hits.find((h) => h.name.toLowerCase() === typed.toLowerCase()) ?? { name: typed }) : null
    const list = own && !acts.some((x) => sameArtist(x, own)) ? [...acts, own] : acts
    if (!list.length) return setErr({ at: 'artist', text: 'Add at least one artist.' })
    if (!f.date) return setErr({ at: 'date', text: 'Choose the date.' })
    if (f.date < isoDay(Date.now())) return setErr({ at: 'date', text: 'Choose today or a later date.' })
    if (!f.venue.trim()) return setErr({ at: 'venue', text: 'Write the venue.' })
    const next: ManualShow = {
      id: show?.id ?? `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      artists: list,
      date: f.date,
      time: f.time || undefined,
      venue: f.venue.trim(),
      city: f.city.trim() || city,
      link: f.link.trim() || undefined,
    }
    concertsStore.saveShow(next)
    toast.show({ text: `${whoText(list)} ${show ? 'saved' : 'added'}`, action: { label: 'Undo', onClick: () => (show ? concertsStore.saveShow(show) : concertsStore.removeShow(next.id)) } })
    onClose()
  }
  const title = show ? 'Edit show' : 'Add a show'

  return (
    <Popup label={title} scrim className="dsheet" onClose={onClose} style={{ zIndex: 5, top: 88, left: 0, right: 0, bottom: 'auto', margin: '0 auto', width: 640, maxWidth: 'calc(100% - 48px)', height: 'auto', maxHeight: 'min(840px, calc(100% - 216px))', transformOrigin: '50% 40%' }}>
      <form className="edform" onSubmit={save} noValidate style={sx('flex: 1; min-height: 0; display: flex; flex-direction: column')}>
        <header style={sx('flex: none; display: flex; align-items: center; padding: 18px 16px 6px 28px')}>
          <h2 style={sx('flex: 1; margin: 0; font-size: 26px; font-weight: 400')}>{title}</h2>
          <Ib label="Close" icon="close" onClick={onClose} />
        </header>
        <div style={{ padding: '18px 28px 8px', display: 'grid', gap: 20, ...(phone ? { overflowY: 'auto' as const } : null) }}>
          <div>
            <div className="gact">
              <Field
                label="Artists"
                bad={err?.at === 'artist'}
                inputRef={input}
                data-first
                value={q}
                onChange={(e) => (setErr(null), setQ(e.target.value), setSel(0))}
                role="combobox"
                aria-expanded={hits.length > 0}
                spellCheck={false}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' && !q && acts.length) setActs(acts.slice(0, -1))
                  if (!hits.length) return
                  if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), setQ(''))
                  else if (e.key === 'ArrowDown') (e.preventDefault(), setSel(Math.min(hits.length - 1, at + 1)))
                  else if (e.key === 'ArrowUp') (e.preventDefault(), setSel(Math.max(0, at - 1)))
                  else if (e.key === 'Enter') (e.preventDefault(), add(hits[at]))
                }}
              />
              {hits.length > 0 && (
                <div className="gsg" role="listbox">
                  {hits.map((a, i) => {
                    const pic = actPic(c, a)
                    return (
                      <button key={`${a.id ?? a.dz ?? a.name}`} type="button" role="option" aria-selected={i === at} className={i === at ? 'on' : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => add(a)}>
                        {pic ? <Thumb pic={pic} /> : <i>{[...a.name][0].toUpperCase()}</i>}
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span className="mm-1">{a.name}</span>
                          <span className="mm-1 ss">{a.id ? 'In your library' : 'Not in your library'}</span>
                        </span>
                        <Sym name="add" size={20} />
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            {acts.length > 0 && (
              <div className="gac">
                {acts.map((a, i) => {
                  const pic = actPic(c, a)
                  return (
                    <span className="gch" key={a.id ?? a.dz ?? a.name}>
                      <button type="button" className={pic ? 'pic' : undefined} onClick={() => setActs([a, ...acts.filter((x) => x !== a)])} title="Make headliner">
                        {pic && <Thumb pic={pic} />}
                        {a.name}
                        {!i && acts.length > 1 && <small>Headliner</small>}
                      </button>
                      <button type="button" className="gx" onClick={() => setActs(acts.filter((x) => x !== a))} aria-label={`Remove ${a.name}`} title={`Remove ${a.name}`}>
                        <Sym name="close" size={18} />
                      </button>
                    </span>
                  )
                })}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <Field label="Date" type="date" flex={1.5} bad={err?.at === 'date'} value={f.date} onChange={(e) => patch({ date: e.target.value })} />
            <Field label="Starts" type="time" flex={1} value={f.time} onChange={(e) => patch({ time: e.target.value })} />
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <Field label="Venue" flex={1.5} bad={err?.at === 'venue'} value={f.venue} onChange={(e) => patch({ venue: e.target.value })} />
            <Field label="City" flex={1} value={f.city} onChange={(e) => patch({ city: e.target.value })} />
          </div>
          <Field label="Ticket link, if you have it" inputMode="url" value={f.link} onChange={(e) => patch({ link: e.target.value })} />
          {err && (
            <p role="alert" style={sx('margin: -8px 0 0 19px; color: var(--err); font-size: 15px')}>
              {err.text}
            </p>
          )}
        </div>
        <div style={sx('display: flex; justify-content: flex-end; gap: 12px; padding: 16px 28px 24px')}>
          <button type="button" className="chip" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="chip lead">
            {show ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </Popup>
  )
}
