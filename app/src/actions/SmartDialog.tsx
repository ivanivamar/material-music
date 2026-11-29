/**
 * New smart playlist / Edit rules (DS SmartPlaylistDialog): starting points, the name, the rules (all / any),
 * the order and an optional limit, beside a live preview of what matches right now. Every control is the kit's
 * (Dropdown box, NumberBox, InputBox, Segmented, Toggle, Chip, Button, IconButton).
 */
import { useMemo, useState } from 'react'
import { Art, Button, Chip, Dropdown, IconButton, InputBox, NumberBox, Segmented, TextField, Toggle, useToast } from '../components/ui'
import { CoverMosaic } from '../pages/playlists/PlaylistCover'
import { useGenres } from '../state/genres'
import { GenreCombo } from './GenreCombo'
import { useHistory } from '../state/history'
import { useLibrary } from '../state/library'
import { usePlaylists } from '../state/playlists'
import {
  COUNT_OPS,
  DECADE_OPS,
  FIELDS,
  PRESETS,
  SORTS,
  TEXT_OPS,
  TIME_OPS,
  UNITS,
  YEAR_OPS,
  defaultRule,
  evaluateSmart,
  libraryFacets,
  type Facets,
  presetName,
  type Field,
  type Rule,
  type SmartRules,
  type SortBy,
  type Unit,
} from '../state/smart'
import { fmtTotal, plural } from '../state/views'
import { actions } from './actions'
import { Shell } from './Dialogs'
import { createSmartPlaylist, saveSmartRules } from './ops'

const BLANK: SmartRules = { match: 'all', rules: [], sort: { by: 'added' }, limit: null }


export function SmartDialog({ playlistId }: { playlistId?: string }) {
  const toast = useToast()
  const { data } = useLibrary()
  const { plays } = useHistory()
  const { doc: genreDoc, pass } = useGenres()
  const facets = useMemo(() => (data ? libraryFacets(data, genreDoc) : null), [data, genreDoc])
  const { byId } = usePlaylists()
  const editing = playlistId ? byId.get(playlistId) : undefined
  const [draft, setDraft] = useState<SmartRules>(() => editing?.smart ?? PRESETS[0].make(data ? libraryFacets(data, genreDoc) : null))
  const [preset, setPreset] = useState<string | null>(editing ? null : PRESETS[0].key)
  const [typed, setName] = useState(editing?.name ?? '')
  /** the name still follows the chosen starting point (until typed over) */
  const [autoName, setAutoName] = useState(!editing)
  // a genre / decade starting point names the playlist after the value picked
  const name = autoName && preset ? presetName(preset, draft) : typed

  const result = useMemo(() => (data ? evaluateSmart(data, plays, genreDoc, draft) : null), [data, plays, genreDoc, draft])
  const seconds = useMemo(() => (data && result ? result.ids.reduce((s, id) => s + (data.tracks[id]?.duration ?? 0), 0) : 0), [data, result])
  const covers = useMemo(() => {
    const out: string[] = []
    const seen = new Set<string>()
    for (const id of result?.ids ?? []) {
      const t = data?.tracks[id]
      if (!t || seen.has(t.albumId)) continue
      seen.add(t.albumId)
      const c = data?.albums[t.albumId]?.cover
      if (c) out.push(c)
      if (out.length === 4) break
    }
    return out
  }, [data, result])

  if (playlistId && !editing?.smart) return null

  const setRule = (id: string, r: Rule) => setDraft((d) => ({ ...d, rules: d.rules.map((x) => (x.id === id ? r : x)) }))
  const dropRule = (id: string) => setDraft((d) => ({ ...d, rules: d.rules.filter((x) => x.id !== id) }))
  const addRule = () => setDraft((d) => ({ ...d, rules: [...d.rules, defaultRule(d.rules.some((r) => r.field === 'genre') ? 'decade' : 'genre', facets)] }))
  const pickPreset = (key: string) => {
    const p = PRESETS.find((x) => x.key === key)
    if (!p) return
    setPreset(key)
    setDraft(p.make(facets))
  }

  const ok = !!name.trim()
  const save = () => {
    if (!ok) return
    actions.closeDialog()
    if (editing) saveSmartRules(toast, editing.id, draft)
    else {
      const desc = preset && !draft.rules.some((r) => r.field === 'genre' || r.field === 'decade') ? (PRESETS.find((p) => p.key === preset)?.description ?? '') : ''
      createSmartPlaylist(toast, name, draft, desc)
    }
  }

  const count = result?.ids.length ?? 0
  const countText = count ? `${plural(count, 'song', 'songs')}${seconds ? ` · ${fmtTotal(seconds)}` : ''}` : 'No songs match'
  const firstTracks = (result?.ids ?? []).slice(0, 4).map((id) => data?.tracks[id]).filter(Boolean)
  return (
    <Shell label={editing ? `Rules · ${editing.name}` : 'New smart playlist'} onClose={() => actions.closeDialog()} wide width={860}>
      <form
        className="dlg-new sm"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {!editing && (
          <div className="sn-sm-starts" role="radiogroup" aria-label="Start from">
            {PRESETS.map((p) => (
              <Chip key={p.key} role="radio" check={false} selected={preset === p.key} onClick={() => pickPreset(p.key)}>
                {p.name}
              </Chip>
            ))}
            <Chip
              role="radio"
              check={false}
              selected={preset === null}
              onClick={() => {
                setPreset(null)
                setDraft({ ...BLANK, rules: [defaultRule('genre', facets)] })
                if (autoName) setName('')
                setAutoName(false)
              }}
            >
              Start blank
            </Chip>
          </div>
        )}

        <div className="sn-sm-grid">
          <div className="sn-sm-main">
            <div className="sn-sm-name">
              <CoverMosaic covers={covers} icon="auto_awesome" />
              {editing ? (
                <div className="sm-name">{editing.name}</div>
              ) : (
                <TextField
                  label="Name"
                  value={name}
                  onChange={(v) => {
                    setName(v)
                    setAutoName(false)
                  }}
                  inputProps={{ maxLength: 120, enterKeyHint: 'done', placeholder: 'Name it' }}
                />
              )}
            </div>

            <section className="sn-sm-block">
              <div className="sn-sm-match">
                <span>Songs that match</span>
                <Segmented
                  label="Match"
                  size={32}
                  checks={false}
                  value={draft.match}
                  options={[
                    { value: 'all', label: 'all' },
                    { value: 'any', label: 'any' },
                  ]}
                  onChange={(v) => setDraft((d) => ({ ...d, match: v }))}
                />
                <span>{draft.rules.length === 1 ? 'of this rule' : 'of these rules'}</span>
              </div>
              <div className="sn-sm-rules">
                {draft.rules.map((r) => (
                  <RuleRow key={r.id} r={r} f={facets} onChange={(x) => setRule(r.id, x)} onRemove={() => dropRule(r.id)} />
                ))}
                {!draft.rules.length && <div className="sn-sm-none">No rules: every song in your library.</div>}
              </div>
              {pass && draft.rules.some((r) => r.field === 'genre') && (
                <span className="sn-t-caption sn-t-faint">
                  Filling in genres from MusicBrainz · {pass.done} of {pass.total} artists
                </span>
              )}
              <Button variant="outlined" size="sm" icon="add" onClick={addRule}>
                Add rule
              </Button>
            </section>

            <section className="sn-sm-block sn-sm-order">
              <div className="sn-sm-line">
                <span>Order</span>
                <Select
                  value={draft.sort.by}
                  options={SORTS}
                  label="Order"
                  className="sn-sm-sort"
                  onChange={(by: SortBy) => setDraft((d) => ({ ...d, sort: by === 'playsIn' ? { by, amount: d.sort.amount ?? 1, unit: d.sort.unit ?? 'months' } : { by } }))}
                />
                {draft.sort.by === 'playsIn' && (
                  <Period amount={draft.sort.amount ?? 1} unit={draft.sort.unit ?? 'months'} onChange={(amount, unit) => setDraft((d) => ({ ...d, sort: { ...d.sort, amount, unit } }))} />
                )}
              </div>
              <div className="sn-sm-line">
                <span>Limit to</span>
                <NumberBox
                  label="Number of songs"
                  min={1}
                  value={draft.limit ?? 50}
                  disabled={draft.limit === null}
                  onChange={(n) => setDraft((d) => ({ ...d, limit: n }))}
                />
                <span className={`sn-sm-unitlabel ${draft.limit === null ? 'is-off' : ''}`}>songs</span>
                <span className="grow" />
                <Toggle checked={draft.limit !== null} onChange={(v) => setDraft((d) => ({ ...d, limit: v ? (d.limit ?? 50) : null }))} label="Limit the number of songs" />
              </div>
            </section>
          </div>

          <aside className="sn-sm-preview" aria-live="polite">
            <div className="sn-sm-preview-head">
              <span className="sn-sm-live">
                <i />
                Right now
              </span>
              <b>{countText}</b>
            </div>
            <div className="sn-sm-preview-list">
              {firstTracks.map((t) => (
                <div key={t!.id} className="sn-sm-prev-row">
                  <Art fileId={data?.albums[t!.albumId]?.cover} />
                  <div>
                    <b>{t!.title}</b>
                    <span>{t!.artist}</span>
                  </div>
                </div>
              ))}
            </div>
            <span className="sn-sm-preview-more">Updates itself as your library changes</span>
          </aside>
        </div>

        <div className="dlg-buttons">
          <Button variant="text" onClick={() => actions.closeDialog()}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={editing ? 'check' : 'add'} disabled={!ok}>
            {editing ? 'Save' : 'Create'}
          </Button>
        </div>
      </form>
    </Shell>
  )
}

/* ── Pieces: the kit Dropdown (box), NumberBox and InputBox ── */

function Select<T extends string | number>({ value, options, onChange, label, className }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; className?: string }) {
  return <Dropdown box value={value} options={options} onChange={onChange} label={label} className={className} />
}

function Num({ value, onChange, min = 0, label }: { value: number; onChange: (n: number) => void; min?: number; label: string }) {
  return <NumberBox value={value} onChange={onChange} min={min} label={label} />
}

function Period({ amount, unit, onChange }: { amount: number; unit: Unit; onChange: (amount: number, unit: Unit) => void }) {
  return (
    <>
      <Num value={amount} min={1} label="How many" onChange={(n) => onChange(n, unit)} />
      <Select value={unit} label="Unit" className="sn-sm-unit" options={UNITS.map((u) => ({ value: u.value, label: amount === 1 ? u.one : u.many }))} onChange={(u) => onChange(amount, u)} />
    </>
  )
}

function RuleRow({ r, f, onChange, onRemove }: { r: Rule; f: Facets | null; onChange: (r: Rule) => void; onRemove: () => void }) {
  const genres = f?.genres ?? []
  const decades = f?.decades ?? []

  let rest: React.ReactNode = null
  switch (r.field) {
    case 'added':
    case 'lastPlayed':
      rest = (
        <>
          <Select value={r.op} options={TIME_OPS} label="Condition" className="sn-sm-op" onChange={(op) => onChange({ ...r, op })} />
          <Period amount={r.amount} unit={r.unit} onChange={(amount, unit) => onChange({ ...r, amount, unit })} />
        </>
      )
      break
    case 'plays':
      rest = (
        <>
          <Select value={r.op} options={COUNT_OPS} label="Condition" className="sn-sm-op" onChange={(op) => onChange({ ...r, op })} />
          <Num value={r.value} label="Plays" onChange={(value) => onChange({ ...r, value })} />
          <span className="sn-sm-unitlabel">{r.value === 1 ? 'play' : 'plays'}</span>
        </>
      )
      break
    case 'playsIn':
      rest = (
        <>
          <Period amount={r.amount} unit={r.unit} onChange={(amount, unit) => onChange({ ...r, amount, unit })} />
          <Select value={r.op} options={COUNT_OPS} label="Condition" className="sn-sm-op" onChange={(op) => onChange({ ...r, op })} />
          <Num value={r.value} label="Plays" onChange={(value) => onChange({ ...r, value })} />
        </>
      )
      break
    case 'decade':
      rest = (
        <>
          <Select value={r.op} options={DECADE_OPS} label="Condition" className="sn-sm-op" onChange={(op) => onChange({ ...r, op })} />
          <Select
            value={r.value}
            label="Decade"
            className="sn-sm-val"
            options={[...new Set([...decades, r.value])].sort((a, b) => b - a).map((d) => ({ value: d, label: `${d}s` }))}
            onChange={(value) => onChange({ ...r, value })}
          />
        </>
      )
      break
    case 'year':
      rest = (
        <>
          <Select value={r.op} options={YEAR_OPS} label="Condition" className="sn-sm-op" onChange={(op) => onChange({ ...r, op })} />
          <Num value={r.value} min={1900} label="Year" onChange={(value) => onChange({ ...r, value })} />
        </>
      )
      break
    default:
      rest = (
        <>
          <Select value={r.op} options={TEXT_OPS} label="Condition" className="sn-sm-op" onChange={(op) => onChange({ ...r, op })} />
          {r.field === 'genre' ? (
            <GenreCombo
              className="sn-sm-val"
              inputClassName="sn-input"
              value={r.value}
              genres={genres}
              counts={f?.genreSongs}
              closeOnPick
              onChange={(value) => onChange({ ...r, value })}
              onPick={(value) => onChange({ ...r, value })}
              inputProps={{ 'aria-label': 'Genre', placeholder: 'Genre' }}
            />
          ) : (
            <InputBox
              className="sn-sm-val"
              value={r.value}
              label="Value"
              inputProps={{ placeholder: r.field === 'artist' ? 'Artist name' : r.field === 'album' ? 'Album title' : 'Song title' }}
              onChange={(value) => onChange({ ...r, value })}
            />
          )}
        </>
      )
  }

  return (
    <div className="sn-sm-rule">
      <Select
        value={r.field}
        options={FIELDS}
        label="Field"
        className="sn-sm-field"
        onChange={(field: Field) => {
          if (field !== r.field) onChange({ ...defaultRule(field, f), id: r.id })
        }}
      />
      {rest}
      <IconButton icon="close" label="Remove rule" size="sm" className="sn-sm-del" onClick={onRemove} />
    </div>
  )
}
