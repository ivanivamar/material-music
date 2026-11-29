/**
 * Batch upload, left column (DS UploadBatch list): select-all, filter chips with counts, Upload / Pause all /
 * Resume, the release rows and a footer with the overall progress.
 *
 * Row (DS UploadRow): checkbox · cover · title / artist · tracks found · status · a progress line along the
 * bottom. Click a row = focus it (clears the ticks); click its checkbox = tick it (focus unchanged).
 */
import { Art, Button, Checkbox, Chip } from '../../components/ui'
import type { Catalogue } from '../../state/library'
import { clearFinished, pause, resume, setChecked, setFilter, setFocus, start, toggleChecked, type UploadAlbum, type UploadFilter, type UploadState } from '../../state/upload'
import { inFilter, isActive, issueOf, missingOf, releasePct, statusOf, type BatchView, type RowStatus } from '../../state/uploadViews'
import { plural } from '../../state/views'

const FILTERS: [UploadFilter, string][] = [
  ['all', 'All'],
  ['need', 'Needs you'],
  ['prog', 'In progress'],
  ['added', 'Added'],
]

export function ReleaseList({ s, cat, view }: { s: UploadState; cat: Catalogue | null; view: BatchView }) {
  const shown = s.albums.filter((a) => inFilter(a, s, cat, s.filter))
  const checked = new Set(s.checked)
  const multi = s.checked.length >= 2
  const allOn = shown.length > 0 && shown.every((a) => checked.has(a.key))
  const some = shown.some((a) => checked.has(a.key))
  const focus = s.albums.some((a) => a.key === s.focus) ? s.focus : (s.albums[0]?.key ?? null)
  const skipped = [s.skipped > 0 && `${plural(s.skipped, 'file', 'files')} skipped (not FLAC)`, s.unreadable > 0 && `${plural(s.unreadable, 'file', 'files')} unreadable`].filter(Boolean).join(' · ')

  return (
    <section className="sn-up-list" aria-label="Releases">
      <div className="sn-up-toolbar">
        <Checkbox checked={allOn} indeterminate={!allOn && some} label="Select all shown" onChange={() => setChecked(allOn ? [] : shown.map((a) => a.key))} />
        <div className="sn-chips" role="group" aria-label="Filter">
          {FILTERS.map(([k, label]) => (
            <Chip key={k} selected={s.filter === k} className={k === 'need' && view.counts.need > 0 ? 'sn-chip--warn' : undefined} onClick={() => setFilter(k)}>
              {label} {view.counts[k]}
            </Chip>
          ))}
        </div>
      </div>

      <div className="sn-up-rows" role="list">
        {shown.map((a) => (
          <Row key={a.key} a={a} s={s} cat={cat} focused={!multi && a.key === focus} checked={checked.has(a.key)} />
        ))}
        {!shown.length && <div className="sn-empty-line">Nothing here right now.</div>}
      </div>

      <footer className="sn-up-foot">
        <div className="sn-up-foot-text">
          <div className="sn-up-foot-line" role="status">
            <strong>{view.footLead}</strong>
            <span>{[view.footTail, skipped].filter(Boolean).join(' · ')}</span>
          </div>
          <div className="sn-up-foot-bar" aria-hidden>
            <i style={{ width: `${view.pct}%` }} />
          </div>
        </div>
        {view.counts.added > 0 && (
          <Button variant="text" size="sm" onClick={clearFinished}>
            Clear finished
          </Button>
        )}
        <BatchButton view={view} />
      </footer>
    </section>
  )
}

function BatchButton({ view }: { view: BatchView }) {
  if (view.button === 'upload')
    return (
      <Button variant="primary" size="sm" icon="upload" onClick={start} disabled={!view.canUpload}>
        Upload
      </Button>
    )
  if (view.button === 'pause')
    return (
      <Button variant="outlined" size="sm" icon="pause" onClick={pause}>
        Pause all
      </Button>
    )
  return (
    <Button variant="outlined" size="sm" icon="play_arrow" onClick={resume}>
      Resume
    </Button>
  )
}

/** The cover: the dropped art, else the library's cover. */
export function Thumb({ a, cat }: { a: UploadAlbum; cat: Catalogue | null }) {
  return <Art src={a.coverUrl} fileId={a.coverUrl ? null : cat?.albums[a.albumId]?.cover} />
}

const TONE: Record<RowStatus['tone'], string> = { warn: 'warn', live: 'live', ready: 'live', added: 'added', queued: 'queued', skip: 'queued' }

export function UploadStatus({ st }: { st: RowStatus }) {
  return <span className={`sn-up-status sn-up-status--${TONE[st.tone]}`}>{st.label}</span>
}

function Row({ a, s, cat, focused, checked }: { a: UploadAlbum; s: UploadState; cat: Catalogue | null; focused: boolean; checked: boolean }) {
  const st = statusOf(a, s, cat)
  const issue = issueOf(a, s, cat)
  const m = missingOf(a, s)
  const total = Math.max(m.total, m.found)
  const pct = releasePct(a, s)
  const live = isActive(a, s)
  return (
    <div
      role="listitem"
      tabIndex={0}
      className={`sn-up-row ${focused ? 'is-focused' : ''} ${checked ? 'is-checked' : ''} ${a.phase === 'added' ? 'is-added' : ''} ${a.skipped ? 'is-skipped' : ''}`}
      aria-current={focused || undefined}
      onClick={() => setFocus(a.key)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        setFocus(a.key)
      }}
    >
      <Checkbox checked={checked} label={`Select ${a.title}`} onChange={() => toggleChecked(a.key)} />
      <Thumb a={a} cat={cat} />
      <div className="sn-track-text">
        <span className="sn-track-title">{a.title}</span>
        <span className="sn-track-sub">{a.artist}</span>
      </div>
      <span className={`sn-up-found ${m.found < total ? 'is-short' : ''}`}>
        {m.found} of {plural(total, 'track', 'tracks')}
      </span>
      <UploadStatus st={st} />
      {(live || pct > 0) && !a.skipped && <span className={`sn-up-line ${issue ? 'is-warn' : ''}`} style={{ '--pct': `${pct}%` } as React.CSSProperties} />}
    </div>
  )
}
