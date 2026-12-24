/**
 * Add a show yourself (DS ShowDialog): for shows Ticketmaster doesn't list. One or more artists (required,
 * the first is the headliner; ArtistsPicker), date (today or later), start time, venue, city (defaults to
 * the home city) and ticket link. Edit adds Remove. Saved shows live in Firestore state/concerts
 * (state/concerts.ts); the daily refresh never changes them.
 */
import { useState } from 'react'
import { Button, Dialog, TextField, useToast } from '../../components/ui'
import { resolveArtists } from '../../state/concertDoc'
import { concertsStore, isoDay, type ManualShow, type ShowArtist } from '../../state/concerts'
import { actsLabel, shortDate } from '../../state/concertViews'
import { useLibrary } from '../../state/library'
import { ArtistsPicker } from './ArtistsPicker'

export type DialogState = { mode: 'add' } | { mode: 'edit'; show: ManualShow }

interface Fields {
  artists: ShowArtist[]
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
    edit ? { artists: data ? resolveArtists(data, edit.artists) : edit.artists, date: edit.date, time: edit.time ?? '', venue: edit.venue, city: edit.city, link: edit.link ?? '' } : { artists: [], date: '', time: '', venue: '', city: homeCity, link: '' },
  )
  const patch = (p: Partial<Fields>) => setF((x) => ({ ...x, ...p }))
  const today = isoDay(Date.now())
  const past = !!f.date && f.date < today
  const canSave = f.artists.length > 0 && !!f.date && !past && f.venue.trim().length > 0

  const save = () => {
    if (!canSave) return
    const show: ManualShow = {
      id: edit?.id ?? `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      artists: f.artists,
      date: f.date,
      time: f.time || undefined,
      venue: f.venue.trim(),
      city: f.city.trim() || homeCity,
      link: f.link.trim() || undefined,
    }
    concertsStore.saveShow(show)
    toast.show({ icon: 'check', text: `${edit ? 'Saved' : 'Added'} ${actsLabel(f.artists)} · ${shortDate(show.date)}` })
    onClose()
  }
  const remove = () => {
    if (!edit) return
    concertsStore.removeShow(edit.id)
    toast.show({ icon: 'delete', mutedIcon: true, text: `Removed ${actsLabel(f.artists)} at ${edit.venue}`, action: { label: 'Undo', onClick: () => concertsStore.saveShow(edit) } })
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={edit ? 'Edit show' : 'Add a show'}
      subtitle="For shows Ticketmaster doesn’t list. Only you see it, and the daily check won’t change it."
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
        <span className="sn-cx-label">{f.artists.length > 1 ? 'Artists' : 'Artist'}</span>
        {data && <ArtistsPicker c={data} value={f.artists} onChange={(artists) => patch({ artists })} autoFocus={!edit} />}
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
