/** Add a show yourself, or edit one: the artists in bill order, when, where and a ticket link. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../components/ui'
import { inLibrary, searchDzArtists, type DzArtistHit } from '../lib/deezer'
import { resolveArtists, sameArtist } from '../state/concertDoc'
import { concertsStore, isoDay, type ManualShow, type ShowArtist } from '../state/concerts'
import { artistMatches } from '../state/concertViews'
import type { Catalogue } from '../state/library'
import { useIsPhone } from '../state/viewport'
import { Combo, Picked } from './Combo'
import { Field } from './Field'
import { FieldError, FormShell } from './Form'
import { Chip, Sym, type Pic } from './kit'
import { artPic } from './pics'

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

  const patch = (p: Partial<typeof f>) => (setErr(null), setF((x) => ({ ...x, ...p })))
  const add = (a: ShowArtist) => {
    setErr(null)
    setActs([...acts, a])
    setQ('')
    input.current?.focus()
  }

  const save = () => {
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
  const remove = () => {
    concertsStore.removeShow(show!.id)
    toast.show({ text: `${whoText(show!.artists)} removed`, action: { label: 'Undo', onClick: () => concertsStore.saveShow(show!) } })
    onClose()
  }
  return (
    <FormShell title={show ? 'Edit show' : 'Add a show'} width={640} submit={show ? 'Save' : 'Add'} onSubmit={save} onClose={onClose}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20 }}>
        <div>
          <Combo
            label="Artists"
            first
            bad={err?.at === 'artist'}
            inputRef={input}
            value={q}
            onChange={(v) => (setErr(null), setQ(v))}
            items={hits.map((a) => ({ a, key: `${a.id ?? a.dz ?? a.name}`, name: a.name, sub: a.id ? 'In your library' : 'Not in your library', pic: actPic(c, a) }))}
            onPick={(it) => add(it.a)}
            onBack={() => setActs(acts.slice(0, -1))}
          />
          <Picked
            items={acts.map((a, i) => ({ key: `${a.id ?? a.dz ?? a.name}`, name: a.name, pic: actPic(c, a), note: !i && acts.length > 1 ? 'Headliner' : undefined }))}
            onPress={(i) => setActs([acts[i], ...acts.filter((_, k) => k !== i)])}
            pressTitle="Make headliner"
            onRemove={(i) => setActs(acts.filter((_, k) => k !== i))}
          />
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
        <FieldError>{err?.text}</FieldError>
        {phone && show && (
          <Chip onClick={remove} style={{ justifySelf: 'start' }}>
            <Sym name="delete" size={22} />
            Remove this show
          </Chip>
        )}
      </div>
    </FormShell>
  )
}
