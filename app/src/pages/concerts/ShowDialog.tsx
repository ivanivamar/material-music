/**
 * Add a show yourself (DS ShowDialog): for shows the daily check doesn't list. Artist (library only,
 * required), date (today or later), start time, venue, city (defaults to the home city) and ticket link.
 * Edit adds Remove. Saved shows live in Drive concerts.json (state/concerts.ts); the daily refresh never
 * changes them.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Art, Button, Dialog, IconButton, TextField, artistArt, useToast } from '../../components/ui'
import { Icon } from '../../design/icons'
import { concertsStore, isoDay, type ManualShow } from '../../state/concerts'
import { artistMatches, shortDate } from '../../state/concertViews'
import { useLibrary } from '../../state/library'
import { plural } from '../../state/views'

export type DialogState = { mode: 'add' } | { mode: 'edit'; show: ManualShow }

interface Fields {
  artistId: string
  q: string
  date: string
  time: string
  venue: string
  city: string
  link: string
}

function Field({ label, opt, type, value, onChange, placeholder, err }: { label: string; opt?: boolean; type: string; value: string; onChange: (v: string) => void; placeholder?: string; err?: string }) {
  return (
    <TextField
      label={opt ? `${label} (optional)` : label}
      value={value}
      onChange={onChange}
      error={!!err}
      supporting={err}
      inputProps={{ type, placeholder, spellCheck: false, autoComplete: 'off' }}
    />
  )
}

export function ShowDialog({ state, phone, homeCity, onClose }: { state: DialogState; phone: boolean; homeCity: string; onClose: () => void }) {
  const { data } = useLibrary()
  const toast = useToast()
  const edit = state.mode === 'edit' ? state.show : null
  const [f, setF] = useState<Fields>(() =>
    edit ? { artistId: edit.artistId, q: '', date: edit.date, time: edit.time ?? '', venue: edit.venue, city: edit.city, link: edit.link ?? '' } : { artistId: '', q: '', date: '', time: '', venue: '', city: homeCity, link: '' },
  )
  const [sel, setSel] = useState(0)
  const qRef = useRef<HTMLInputElement>(null)
  const patch = (p: Partial<Fields>) => setF((x) => ({ ...x, ...p }))
  const artist = f.artistId ? data?.artists[f.artistId] : undefined
  const sug = useMemo(() => (data && !artist ? artistMatches(data, f.q) : []), [data, artist, f.q])
  const today = isoDay(Date.now())
  const past = !!f.date && f.date < today
  const canSave = !!artist && !!f.date && !past && f.venue.trim().length > 0

  useEffect(() => {
    if (!edit) window.setTimeout(() => qRef.current?.focus({ preventScroll: true }), 60)
  }, [edit])

  const save = () => {
    if (!canSave || !artist) return
    const show: ManualShow = {
      id: edit?.id ?? `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      artistId: artist.id,
      date: f.date,
      time: f.time || undefined,
      venue: f.venue.trim(),
      city: f.city.trim() || homeCity,
      link: f.link.trim() || undefined,
    }
    concertsStore.saveShow(show)
    toast.show({ icon: 'check', text: `${edit ? 'Saved' : 'Added'} ${artist.name} · ${shortDate(show.date)}` })
    onClose()
  }
  const remove = () => {
    if (!edit) return
    concertsStore.removeShow(edit.id)
    toast.show({ icon: 'delete', mutedIcon: true, text: `Removed ${artist?.name ?? 'show'} at ${edit.venue}`, action: { label: 'Undo', onClick: () => concertsStore.saveShow(edit) } })
    onClose()
  }

  const artistBlock = artist ? (
    <div className="sn-cx-picked">
      <Art {...artistArt(artist)} />
      <div>
        <b>{artist.name}</b>
        <span>In your library</span>
      </div>
      <IconButton icon="close" label="Change artist" size="sm" onClick={() => patch({ artistId: '', q: '' })} />
    </div>
  ) : (
    <div className="sn-cx-pick">
      <span className="sn-cx-city">
        <Icon name="search" />
        <input
          ref={qRef}
          value={f.q}
          placeholder="An artist in your library"
          onChange={(e) => {
            patch({ q: e.target.value })
            setSel(0)
          }}
          onKeyDown={(e) => {
            if (!sug.length) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((s) => Math.min(sug.length - 1, s + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((s) => Math.max(0, s - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              patch({ artistId: sug[sel].id, q: '' })
            }
          }}
          spellCheck={false}
          autoComplete="off"
          aria-label="Artist"
        />
      </span>
      {f.q.trim().length > 0 && data && (
        <div className="sn-cx-hits">
          {sug.map((x, i) => (
            <button key={x.id} type="button" className={`sn-cx-hit ${i === sel ? 'is-sel' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => patch({ artistId: x.id, q: '' })}>
              <Art {...artistArt(data.artists[x.id])} />
              {data.artists[x.id]?.name}
              <span className="sn-t-caption sn-t-faint">{plural(x.releases, 'release', 'releases')}</span>
            </button>
          ))}
          {!sug.length && <div className="sn-cx-hint">No artist in your library matches.</div>}
        </div>
      )}
    </div>
  )

  return (
    <Dialog
      open
      onClose={onClose}
      title={edit ? 'Edit show' : 'Add a show'}
      subtitle="For shows the daily check doesn’t list. Only you see it, and the daily check won’t change it."
      size="lg"
      phone="full"
      actionsStart={
        edit && (
          <Button variant="text" icon="delete" className="sn-cx-del" onClick={remove}>
            Remove
          </Button>
        )
      }
      actions={
        <>
          {!phone && (
            <Button variant="text" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button variant="primary" onClick={save} disabled={!canSave}>
            {edit ? 'Save' : 'Add show'}
          </Button>
        </>
      }
    >
      <div className="sn-cx-form">
        <span className="sn-cx-label">Artist</span>
        {artistBlock}
        <div className="sn-cx-grid">
          <Field label="Date" type="date" value={f.date} onChange={(v) => patch({ date: v })} err={past ? 'Pick today or a later date' : undefined} />
          <Field label="Start time" opt type="time" value={f.time} onChange={(v) => patch({ time: v })} />
          <Field label="Venue" type="text" value={f.venue} onChange={(v) => patch({ venue: v })} placeholder="e.g. Sala El Sol" />
          <Field label="City" type="text" value={f.city} onChange={(v) => patch({ city: v })} placeholder="City" />
        </div>
        <Field label="Ticket link" opt type="url" value={f.link} onChange={(v) => patch({ link: v })} placeholder="Paste a link" />
      </div>
    </Dialog>
  )
}
