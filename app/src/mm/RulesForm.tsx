/** New smart playlist and Edit rules: the name, the rules, the order and a limit, beside what matches right now. */
import { useMemo, useState } from 'react'
import { actions } from '../actions/actions'
import { createSmartPlaylist, saveSmartRules } from '../actions/ops'
import { useToast } from '../components/ui'
import { useGenres } from '../state/genres'
import { useHistory } from '../state/history'
import { useLibrary, type Catalogue } from '../state/library'
import { usePlaylists, type Playlist } from '../state/playlists'
import { COUNT_OPS, DECADE_OPS, FIELDS, PRESETS, SORTS, TEXT_OPS, TIME_OPS, UNITS, YEAR_OPS, defaultRule, evaluateSmart, libraryFacets, presetName, rulesText, type Facets, type Field as RuleField, type Rule, type SmartRules, type SortBy, type Unit } from '../state/smart'
import { useIsPhone } from '../state/viewport'
import { Field, NumField } from './Field'
import { FieldError, FormShell } from './Form'
import { Chip, Group, Ib, Picture, SwitchRow, Sym, sx } from './kit'
import { NAME_MAX, nameError } from './PlaylistForm'
import { Select } from './Select'
import { songsN } from './rows'

const BLANK: SmartRules = { match: 'all', rules: [], sort: { by: 'added' }, limit: null }
const STARTS = [...PRESETS.map((p) => ({ key: p.key, name: p.name })), { key: 'blank', name: 'Blank' }]
const OPS = { added: TIME_OPS, lastPlayed: TIME_OPS, plays: COUNT_OPS, playsIn: COUNT_OPS, genre: TEXT_OPS, artist: TEXT_OPS, album: TEXT_OPS, title: TEXT_OPS, decade: DECADE_OPS, year: YEAR_OPS } as Record<RuleField, { value: string; label: string }[]>
/** short enough for their fields */
const ORDER = SORTS.map((s) => ({ value: s.value as string, label: { playsIn: 'Most played in…', random: 'Random every day' }[s.value as string] ?? s.label }))
const units = (n: number) => UNITS.map((u) => ({ value: u.value as string, label: n === 1 ? u.one : u.many }))
const SHOWN = 6

export function RulesPopup({ playlistId }: { playlistId?: string }) {
  const { data } = useLibrary()
  const p = usePlaylists().byId.get(playlistId ?? '')
  if (!data || (playlistId && !p?.smart)) return null
  return <RulesForm c={data} p={p} />
}

function RulesForm({ c, p }: { c: Catalogue; p?: Playlist }) {
  const toast = useToast()
  const phone = useIsPhone()
  const { plays } = useHistory()
  const { doc } = useGenres()
  const { list } = usePlaylists()
  const facets = useMemo(() => libraryFacets(c, doc), [c, doc])
  const [draft, setDraft] = useState<SmartRules>(() => p?.smart ?? PRESETS[0].make(facets))
  const [start, setStart] = useState(p ? null : PRESETS[0].key)
  /** null: the name still follows the starting point */
  const [typed, setTyped] = useState<string | null>(p?.name ?? null)
  const name = typed ?? (start && start !== 'blank' ? presetName(start, draft) : '')
  const [err, setErr] = useState('')
  const found = useMemo(() => evaluateSmart(c, plays, doc, draft).ids, [c, plays, doc, draft])
  const close = () => actions.closeDialog()

  const patch = (x: Partial<SmartRules>) => (setErr(''), setDraft((d) => ({ ...d, ...x })))
  const setRule = (r: Rule) => patch({ rules: draft.rules.map((x) => (x.id === r.id ? r : x)) })
  const begin = (key: string) => {
    setErr('')
    setStart(key)
    setDraft(PRESETS.find((x) => x.key === key)?.make(facets) ?? BLANK)
  }
  const save = () => {
    const bad = nameError(name, list, p?.id)
    if (bad) return setErr(bad)
    close()
    if (p) return saveSmartRules(toast, p.id, draft, name.trim())
    const preset = PRESETS.find((x) => x.key === start)
    createSmartPlaylist(toast, name.trim(), draft, preset && !draft.rules.some((r) => r.field === 'genre' || r.field === 'decade') ? preset.description : '')
  }

  const left = (
    <>
      <Field label="Name" data-first bad={!!err} value={name} maxLength={NAME_MAX} onChange={(e) => (setErr(''), setTyped(e.target.value))} />
      <FieldError>{err}</FieldError>
      {!p && (
        <>
          <p style={sx('margin: 22px 0 10px 4px; color: var(--q); font-size: 15px')}>Start from</p>
          <div style={sx('display: flex; flex-wrap: wrap; gap: 8px')}>
            {STARTS.map((s) => (
              <Chip key={s.key} aria-pressed={s.key === start} onClick={() => begin(s.key)} style={sx('min-height: 40px; padding: 0 16px; border-radius: 20px; font-size: 15px')}>
                {s.name}
              </Chip>
            ))}
          </div>
        </>
      )}
      <div className={phone ? 'pmr' : undefined} style={sx('display: flex; align-items: center; gap: 12px; min-height: 44px; margin: 22px 0 10px 4px; font-size: 17px')}>
        <span>Songs that match</span>
        <Group
          label="Match"
          value={draft.match}
          options={[
            { value: 'all', label: 'all' },
            { value: 'any', label: 'any' },
          ]}
          onChange={(match) => patch({ match })}
          height={40}
        />
        <span>of these rules</span>
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {draft.rules.map((r, i) => (
          <RuleRow key={r.id} n={i + 1} r={r} facets={facets} onChange={setRule} onRemove={() => patch({ rules: draft.rules.filter((x) => x.id !== r.id) })} />
        ))}
      </div>
      {!draft.rules.length && <p style={sx('margin: 6px 4px 10px; color: var(--q); font-size: 16px')}>No rules, so every song in your library matches.</p>}
      <Chip onClick={() => patch({ rules: [...draft.rules, defaultRule(draft.rules.some((r) => r.field === 'genre') ? 'decade' : 'genre', facets)] })} style={sx('margin-top: 10px; min-height: 44px; padding: 0 18px 0 12px; border-radius: 22px')}>
        <Sym name="add" size={22} />
        Add rule
      </Chip>
      <div className="mm-ord" style={sx('display: flex; align-items: center; flex-wrap: wrap; gap: 14px; margin: 26px 0 14px; font-size: 17px')}>
        <Select label="Order" value={draft.sort.by as string} options={ORDER} onChange={(by) => patch({ sort: by === 'playsIn' ? { by, amount: draft.sort.amount ?? 1, unit: draft.sort.unit ?? 'months' } : { by: by as SortBy } })} style={{ width: 240, flex: 'none' }} />
        {draft.sort.by === 'playsIn' && <Period amount={draft.sort.amount ?? 1} unit={draft.sort.unit ?? 'months'} onChange={(x) => patch({ sort: { ...draft.sort, ...x } })} />}
        <span style={{ flex: 1 }} />
        <SwitchRow small on={draft.limit !== null} onClick={() => patch({ limit: draft.limit === null ? 50 : null })}>
          Limit
        </SwitchRow>
        {draft.limit !== null && <NumField label="Songs at most" value={draft.limit} min={1} max={5000} onChange={(limit) => patch({ limit })} box={{ width: 160, flex: 'none' }} />}
      </div>
    </>
  )
  const right = (
    <>
      <p style={{ margin: 0, fontSize: 20 }}>{found.length === 1 ? '1 song matches now' : `${found.length.toLocaleString('en-GB')} songs match now`}</p>
      <p style={sx('margin: 6px 0 16px; color: var(--q); font-size: 15px; line-height: 1.4')}>{rulesText(draft)}</p>
      {found.slice(0, SHOWN).map((id) => {
        const t = c.tracks[id]
        return (
          <div key={id} style={sx('display: flex; align-items: center; gap: 14px; min-height: 58px')}>
            <Picture pic={{ fileId: c.albums[t.albumId]?.cover }} r="11px" style={{ width: 44, height: 44, flex: 'none' }} />
            <span style={{ minWidth: 0, lineHeight: 1.3 }}>
              <span className="mm-1" style={{ fontSize: 16 }}>
                {t.title}
              </span>
              <span className="mm-1" style={sx('color: var(--q); font-size: 14px')}>
                {t.artist}
              </span>
            </span>
          </div>
        )
      })}
      {!found.length && <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45 }}>Nothing matches yet. Songs will appear here when they do.</p>}
      {found.length > SHOWN && <p style={sx('margin: 10px 0 0; color: var(--q); font-size: 15px')}>And {songsN(found.length - SHOWN).replace(' song', ' more song')}</p>}
    </>
  )
  return (
    <FormShell bare title={p ? 'Edit rules' : 'New smart playlist'} width={1080} submit={p ? 'Save' : 'Create'} onSubmit={save} onClose={close}>
      <div className={phone ? 'prul' : undefined} style={phone ? undefined : sx('flex: 1; min-height: 0; display: flex')}>
        <div className={phone ? 'prl1' : undefined} style={phone ? undefined : sx('flex: 1; min-width: 0; overflow-y: auto; padding: 14px 28px 8px')}>
          {left}
        </div>
        <div aria-live="polite" style={phone ? undefined : sx('width: 340px; flex: none; overflow-y: auto; padding: 14px 28px 8px 12px')}>
          {right}
        </div>
      </div>
    </FormShell>
  )
}

/** "3 months" */
const Period = ({ amount, unit, onChange }: { amount: number; unit: Unit; onChange: (x: { amount: number; unit: Unit }) => void }) => (
  <span className="mm-per">
    <NumField hideLabel label="How many" value={amount} min={1} max={999} onChange={(n) => onChange({ amount: n, unit })} box={{ flex: 1, minWidth: 0 }} />
    <Select hideLabel label="Period" value={unit as string} options={units(amount)} onChange={(u) => onChange({ amount, unit: u as Unit })} style={{ width: 130, flex: 'none' }} />
  </span>
)

function RuleRow({ n, r, facets, onChange, onRemove }: { n: number; r: Rule; facets: Facets; onChange: (r: Rule) => void; onRemove: () => void }) {
  const what = FIELDS.find((f) => f.value === r.field)?.label ?? r.field
  const set = (x: object) => onChange({ ...r, ...x } as Rule)
  const setOp = (op: string) => {
    // "is" picks one of your genres; "contains" is typed
    if (r.field === 'genre' && (op === 'is' || op === 'isNot') && !facets.genres.includes(r.value)) return set({ op, value: facets.genres[0] ?? '' })
    set({ op })
  }
  const value = () => {
    if (r.field === 'added' || r.field === 'lastPlayed') return <Period amount={r.amount} unit={r.unit} onChange={set} />
    if (r.field === 'plays' || r.field === 'playsIn')
      return (
        <>
          <NumField hideLabel label="Plays" value={r.value} max={9999} onChange={(value) => set({ value })} box={{ width: 104, flex: 'none' }} />
          <span style={{ color: 'var(--q)' }}>{r.value === 1 ? 'time' : 'times'}</span>
        </>
      )
    if (r.field === 'year') return <NumField hideLabel label="Year" value={r.value} max={2999} onChange={(value) => set({ value })} box={{ width: 104, flex: 'none' }} />
    if (r.field === 'decade') return <Select hideLabel label="Decade" value={String(r.value)} options={[...new Set([r.value, ...facets.decades])].sort((a, b) => b - a).map((d) => ({ value: String(d), label: `${d}s` }))} onChange={(v) => set({ value: Number(v) })} style={{ width: '100%' }} />
    if (r.field === 'genre' && (r.op === 'is' || r.op === 'isNot')) return <Select hideLabel label="Genre" value={r.value} options={[...new Set([...(r.value ? [r.value] : []), ...facets.genres])].sort((a, b) => a.localeCompare(b)).map((g) => ({ value: g, label: g }))} onChange={(value) => set({ value })} style={{ width: '100%' }} />
    return <Field hideLabel label={what} value={'value' in r ? String(r.value) : ''} maxLength={120} placeholder={r.op === 'contains' || r.op === 'notContains' ? 'Text' : what} onChange={(e) => set({ value: e.target.value })} box={{ width: '100%' }} />
  }
  return (
    <div role="group" aria-label={`Rule ${n}`} style={sx('display: flex; align-items: center; gap: 8px')} className="mm-rule">
      <Select hideLabel label="What" value={r.field as string} options={FIELDS} onChange={(f) => f !== r.field && onChange({ ...defaultRule(f as RuleField, facets), id: r.id })} style={{ width: 204, flex: 'none' }} />
      <Select hideLabel label="How" value={r.op as string} options={OPS[r.field]} onChange={setOp} style={{ width: 196, flex: 'none' }} />
      <span style={sx('flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px')}>{value()}</span>
      <Ib label={`Remove rule ${n}`} icon="close" size={22} onClick={onRemove} />
      {r.field === 'playsIn' && (
        <div className="mm-in">
          <span>in the last</span>
          <Period amount={r.amount} unit={r.unit} onChange={set} />
        </div>
      )}
    </div>
  )
}
