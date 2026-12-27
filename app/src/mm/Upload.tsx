/**
 * Upload: a popup from the top bar, and files dropped anywhere in the app. Releases that need you come
 * first; one opens to its songs. The ring around the button follows the whole batch.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { useToast } from '../components/ui'
import { albumHref, artistHref, go } from '../shell/routes'
import { useGenres } from '../state/genres'
import { useLibrary, type Catalogue } from '../state/library'
import { libraryFacets } from '../state/smart'
import { addFiles, addWithoutFailed, addWithoutMissing, clearFinished, editAlbum, editable, pause, resolveDup, resume, retryFailed, setSkipped, start, useUpload, type DroppedFile, type UploadAlbum, type UploadState } from '../state/upload'
import { batchView, isActive, issueOf, missingOf, onServer, releasePct, releaseQuality, uploadable, type Issue } from '../state/uploadViews'
import { listLabels } from '../state/uploadIssues'
import { fmtBytes } from '../state/views'
import { Field } from './Field'
import { Ib, Picture, Sym, cx, sx } from './kit'
import { Popup } from './Popup'
import { Select } from './Select'
import { Wavy } from './Wavy'
import { uploadUi, useUploadOpen } from './uploadUi'
import { songsN } from './rows'

const plural = (n: number, w: string) => `${n.toLocaleString('en-US')} ${n === 1 ? w : `${w}s`}`

/* ── The batch in words ─────────────────────────────── */

function useBatch() {
  const s = useUpload()
  const cat = useLibrary().data
  const v = batchView(s, cat)
  const live = s.albums.filter((a) => !a.skipped)
  const added = live.filter((a) => a.phase === 'added').length
  const bytes = live.reduce((n, a) => n + uploadable(a, s).reduce((m, i) => m + i.size, 0), 0)
  const left = bytes * (1 - v.pct / 100)
  const begun = s.started || live.some((a) => a.phase === 'added' || releasePct(a, s) > 0)
  const running = s.started && !s.paused
  const need = v.needs ? `, ${v.needs} ${v.needs === 1 ? 'needs' : 'need'} you` : ''
  let sum: string
  if (s.reading > 0) sum = `Reading ${plural(s.reading, 'file')}`
  else if (!s.albums.length) sum = 'Nothing is uploading'
  else if (!live.length) sum = 'Nothing left to upload'
  else if (added === live.length) sum = added === 1 ? 'Added to your library' : `All ${added} added to your library`
  else if (running) sum = `${added} of ${live.length} added, ${fmtBytes(left)} left`
  else if (s.started) sum = s.authError ? 'Paused, your sign-in ran out' : `Paused, ${added} of ${live.length} added`
  else if (begun) sum = `${added} of ${live.length} added${need}`
  else sum = `${plural(live.length, 'album')}, ${fmtBytes(bytes)}${need}`
  return { s, cat, v, sum, running, ring: begun && added < live.length }
}

/** The top bar's button, with its ring and how many need you. */
export function UploadButton() {
  const open = useUploadOpen()
  const b = useBatch()
  const label = b.s.albums.length || b.s.reading ? `Upload, ${b.sum}` : 'Upload music'
  return (
    <span className="upw" data-popup="Upload">
      <button type="button" className="ib upb" data-fx="pop" onClick={uploadUi.toggle} aria-label={label} title={label} aria-pressed={open}>
        <Sym name="upload" />
      </button>
      {b.ring && <Wavy ring pct={b.v.pct} run={b.running} />}
      {b.v.needs > 0 && <b aria-hidden="true">{b.v.needs}</b>}
    </span>
  )
}

/* ── Host: pickers, drops, the popup ────────────────── */

async function walk(entry: FileSystemEntry, out: DroppedFile[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
    out.push({ file, rel: entry.fullPath.replace(/^\/+/, '') })
    return
  }
  if (!entry.isDirectory) return
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
    if (!batch.length) break
    for (const e of batch) if (!e.name.startsWith('.') && !e.name.startsWith('$')) await walk(e, out)
  }
}

/** `pick`: gets a function that opens the folder picker (first run has its own button for it). */
export function UploadHost({ pick }: { pick?: RefObject<(() => void) | null> } = {}) {
  const toast = useToast()
  const open = useUploadOpen()
  const [drop, setDrop] = useState(false)
  const folders = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const missing = useRef<HTMLInputElement>(null)
  const into = useRef<string | undefined>(undefined)

  const add = (list: DroppedFile[], key?: string) => {
    if (!list.length) return
    uploadUi.show()
    void addFiles(list, key).then((r) => !r.added && toast.show({ text: key ? 'That file couldn’t be added' : 'Nothing to add there. Upload takes FLAC files' }))
  }
  useEffect(() => {
    if (pick) pick.current = () => folders.current?.click()
  }, [pick])
  const latest = useRef(add)
  useEffect(() => {
    latest.current = add
  })

  // files from outside, dropped anywhere
  useEffect(() => {
    let inside = false // something of the app itself is being dragged
    const from = () => void (inside = true)
    const done = () => void (inside = false)
    const has = (e: DragEvent) => !inside && !!e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
      setDrop(true)
    }
    const leave = (e: DragEvent) => !e.relatedTarget && setDrop(false)
    const land = (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      setDrop(false)
      // entries must be taken now, inside the event
      const entries = [...e.dataTransfer!.items].map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null))
      const plain = [...e.dataTransfer!.files]
      void (async () => {
        const out: DroppedFile[] = []
        if (entries.some(Boolean)) {
          for (const en of entries) if (en) await walk(en, out)
        } else for (const f of plain) out.push({ file: f, rel: f.name })
        latest.current(out)
      })()
    }
    window.addEventListener('dragstart', from)
    window.addEventListener('dragend', done)
    window.addEventListener('dragenter', over)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', land)
    return () => {
      window.removeEventListener('dragstart', from)
      window.removeEventListener('dragend', done)
      window.removeEventListener('dragenter', over)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', land)
    }
  }, [])

  const picked = (e: FormEvent<HTMLInputElement>, key?: string) => {
    const input = e.currentTarget
    add([...(input.files ?? [])].map((f) => ({ file: f, rel: f.webkitRelativePath || f.name })), key)
    input.value = ''
  }
  return (
    <>
      <input ref={folders} type="file" hidden multiple onChange={(e) => picked(e)} {...{ webkitdirectory: '', directory: '' }} />
      <input ref={files} type="file" hidden multiple accept=".flac,audio/flac,image/jpeg,image/png,image/webp" onChange={(e) => picked(e)} />
      <input ref={missing} type="file" hidden multiple accept=".flac,audio/flac" onChange={(e) => picked(e, into.current)} />
      {open && (
        <UploadPop
          onFolders={() => folders.current?.click()}
          onFiles={() => files.current?.click()}
          onMissing={(key) => {
            into.current = key
            missing.current?.click()
          }}
        />
      )}
      {drop && (
        <div className="dz" aria-hidden="true">
          <span>Drop to upload</span>
        </div>
      )}
    </>
  )
}

function UploadPop({ onFolders, onFiles, onMissing }: { onFolders: () => void; onFiles: () => void; onMissing: (key: string) => void }) {
  const { s, cat, v, sum, running } = useBatch()
  const [open, setOpen] = useState<string | null>(null)
  const [tags, setTags] = useState<string | null>(null)
  const editing = tags ? s.albums.find((a) => a.key === tags) : undefined
  const some = s.albums.length > 0
  const rank = (a: UploadAlbum) => (a.skipped || a.phase === 'added' ? 2 : issueOf(a, s, cat) ? 0 : 1)
  const rows = [...s.albums].sort((a, b) => rank(a) - rank(b))
  const fin = !running && s.albums.some((a) => a.phase === 'added' || a.skipped)
  const act = s.started ? (s.paused ? { label: 'Resume', icon: 'upload', go: resume } : { label: 'Pause all', icon: 'pause', go: pause }) : v.canUpload ? { label: 'Upload', icon: 'upload', go: start } : null
  const notes = [
    s.opus === false && 'This browser can’t make the small copies for your phone. Chrome or Edge can.',
    s.skipped > 0 && `${plural(s.skipped, 'file')} left out, not FLAC.`,
    s.unreadable > 0 && `${plural(s.unreadable, 'file')} couldn’t be read.`,
  ].filter(Boolean)

  return (
    <>
      <Popup label="Upload" onClose={uploadUi.hide} style={{ zIndex: 4, top: 74, right: 24, bottom: 'auto', width: 520, height: 'auto', maxHeight: 'calc(100% - 212px)', transformOrigin: '95% 0' }}>
        <header style={sx('display: flex; align-items: center; padding: 14px 14px 0 26px; flex: none')}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={sx('margin: 0; font-size: 22px; font-weight: 400')}>Upload</h2>
            <p role="status" style={sx('margin: 2px 0 0; color: var(--q); font-size: 15px')}>
              {sum}
            </p>
          </div>
          {some && <Ib label="Add more" icon="add" onClick={onFolders} />}
          <Ib label="Close" icon="close" onClick={uploadUi.hide} />
        </header>
        {!some ? (
          <div style={sx('padding: 44px 28px 36px; text-align: center')}>
            <p style={sx('margin: 0; font-size: 24px; line-height: 1.3')}>
              Drop albums, EPs or singles
              <br />
              anywhere in the app
            </p>
            <p style={sx('margin: 12px 0 28px; color: var(--q); font-size: 16px')}>Tags and covers are read from your FLAC files.</p>
            <div style={sx('display: flex; flex-wrap: wrap; justify-content: center; gap: 12px')}>
              <button type="button" className="chip lead" onClick={onFolders}>
                <Sym name="folder_open" />
                Choose folders
              </button>
              <button type="button" className="chip" onClick={onFiles}>
                <Sym name="audio_file" />
                Choose files
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="uls">
              {rows.map((a) => (
                <Row key={a.key} a={a} s={s} cat={cat} open={open === a.key} onToggle={() => setOpen(open === a.key ? null : a.key)} onTags={() => setTags(a.key)} onMissing={() => onMissing(a.key)} />
              ))}
              {notes.length > 0 && <p style={sx('margin: 10px 14px 6px; color: var(--q); font-size: 15px')}>{notes.join(' ')}</p>}
            </div>
            {(act || fin) && (
              <footer className="uft">
                {fin && (
                  <button type="button" className="chip" onClick={clearFinished}>
                    Clear finished
                  </button>
                )}
                <span style={{ flex: 1 }} />
                {act && (
                  <button type="button" className="chip lead" onClick={act.go}>
                    <Sym name={act.icon} size={22} />
                    {act.label}
                  </button>
                )}
              </footer>
            )}
          </>
        )}
      </Popup>
      {editing && <TagForm key={editing.key} a={editing} cat={cat} onClose={() => setTags(null)} />}
    </>
  )
}

/* ── One release ────────────────────────────────────── */

/** "8" · "7 and 9", from "08" or "2-07" */
const trackNames = (labels: string[]) => listLabels(labels.map((l) => l.replace(/^0+(?=\d)/, '')))

function issueText(i: Issue): string {
  if (i.kind === 'missing') return i.info.labels.length === 1 ? `Track ${trackNames(i.info.labels)} is missing.` : `Tracks ${trackNames(i.info.labels)} are missing.`
  if (i.kind === 'dup') return i.count >= i.of ? `You already have this album, in ${i.lib.label}.` : `You already have ${i.count} of these ${i.of} songs, in ${i.lib.label}.`
  const why = i.message.replace(/\.?$/, '.')
  if (i.message.startsWith('Uploaded, but')) return why
  return `${i.count === 1 ? `Track ${trackNames(i.labels)} didn’t upload` : `${i.count} songs didn’t upload`}. ${why}`
}

function Row({ a, s, cat, open, onToggle, onTags, onMissing }: { a: UploadAlbum; s: UploadState; cat: Catalogue | null; open: boolean; onToggle: () => void; onTags: () => void; onMissing: () => void }) {
  const toast = useToast()
  const issue = issueOf(a, s, cat)
  const m = missingOf(a, s)
  const total = Math.max(m.total, m.found)
  const pct = releasePct(a, s)
  const active = isActive(a, s)
  const paused = s.started && s.paused && pct > 0 && !onServer(a, s) && !a.skipped
  const adding = !a.skipped && a.phase !== 'added' && !issue && (a.phase === 'adding' || onServer(a, s))
  const skip = () => {
    setSkipped([a.key], true)
    toast.show({ text: `${a.title} skipped`, action: { label: 'Undo', onClick: () => setSkipped([a.key], false) } })
  }
  const [text, icon, color] = a.skipped
    ? ['Skipped', 'do_not_disturb_on-fill', 'var(--rest)']
    : a.phase === 'added'
      ? ['Added', 'check_circle-fill', 'var(--ok)']
      : issue?.kind === 'failed'
        ? ['Failed', 'error-fill', 'var(--err)']
        : active
          ? [`${Math.round(pct)}%`, '', '']
          : paused
            ? ['Paused', 'pause_circle-fill', 'var(--q)']
            : issue
              ? ['Needs you', 'error-fill', 'var(--warn)']
              : adding
                ? ['Adding', 'sync', 'var(--blue)']
                : ['Queued', 'schedule', 'var(--q)']
  const acts: [string, () => void][] =
    issue?.kind === 'missing'
      ? [
          ['Add the file', onMissing],
          ['Add without it', () => addWithoutMissing(a.key)],
        ]
      : issue?.kind === 'dup'
        ? [
            ['Replace', () => void resolveDup(a.key, 'replace')],
            ['Keep both', () => void resolveDup(a.key, 'both')],
            issue.count >= issue.of ? ['Skip', skip] : ['Only the new ones', () => void resolveDup(a.key, 'skip')],
          ]
        : issue?.kind === 'failed'
          ? [['Retry', () => retryFailed(a.key)], ...(issue.anyUp ? ([['Add without them', () => addWithoutFailed(a.key)]] as [string, () => void][]) : []), ['Skip', skip]]
          : []
  const stop = (fn: () => void) => (e: { stopPropagation: () => void }) => (e.stopPropagation(), fn())
  const leave = (to: string) => stop(() => (uploadUi.hide(), go(to)))
  const libCover = cat?.albums[a.albumId]?.cover
  const canSkip = a.phase === 'pending' && !a.skipped && !adding && issue?.kind !== 'dup' && issue?.kind !== 'failed'

  return (
    <div className={cx('urw', open && 'open', a.skipped && 'dim')}>
      <div className="umain" onClick={onToggle}>
        <Picture pic={a.coverUrl ? { src: a.coverUrl } : { fileId: libCover, icon: 'album' }} r="14px" className="mm-uc" style={{ width: 56, height: 56, flex: 'none' }} />
        <span style={sx('flex: 1; min-width: 0; line-height: 1.3')}>
          <span className="mm-1 el" style={{ fontSize: 17 }}>
            {a.title}
          </span>
          <span className="uar">
            {cat?.artists[a.artistId] ? (
              <button type="button" className="arl" onClick={leave(artistHref(a.artistId))} title={a.artist}>
                {a.artist}
              </button>
            ) : (
              <span className="mm-1 el">{a.artist}</span>
            )}
            <span style={sx('flex: none; white-space: pre')}>, {m.found < total ? `${m.found} of ${songsN(total)}` : songsN(m.found)}</span>
          </span>
        </span>
        {a.phase === 'added' && (
          <button type="button" className="ib ual" data-fx="pop" onClick={leave(albumHref(a.albumId))} aria-label={`Open ${a.title}`} title="Open album">
            <Sym name="album" />
          </button>
        )}
        {icon ? (
          <span className={cx('ust', adding && 'spin')} role="img" aria-label={text} title={text} style={{ color }}>
            <Sym name={icon} />
          </span>
        ) : (
          <span className="ust">{text}</span>
        )}
        <span className="ubt">
          <button type="button" className="ib uch" onClick={stop(onToggle)} aria-expanded={open} aria-label={`Details of ${a.title}`}>
            <Sym name="expand_more" />
          </button>
        </span>
      </div>
      {(active || paused) && <Wavy pct={pct} run={active && !s.paused} />}
      {issue && (
        <div className="uis">
          <p>{issueText(issue)}</p>
          {acts.map(([l, fn], i) => (
            <button key={l} type="button" className={cx('chip', !i && 'lead')} onClick={fn}>
              {l}
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="uop">
          <p>{[releaseQuality(a, s).label, fmtBytes(uploadable(a, s).reduce((n, i) => n + i.size, 0)), a.year, a.genre].filter(Boolean).join(', ')}</p>
          <Songs a={a} s={s} />
          <div className="uac">
            {a.phase === 'pending' && !a.skipped && editable(a, s) && (
              <button type="button" className="chip" onClick={onTags}>
                <Sym name="edit" size={20} />
                Edit tags
              </button>
            )}
            {canSkip && (
              <button type="button" className="chip" onClick={skip}>
                Skip
              </button>
            )}
            {a.skipped && (
              <button type="button" className="chip" onClick={() => setSkipped([a.key], false)}>
                Don’t skip
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

const WORD: Record<string, string> = { reading: 'Reading', encoding: 'Uploading', uploading: 'Uploading', uploaded: 'Uploaded', done: 'Uploaded', error: 'Failed' }

function Songs({ a, s }: { a: UploadAlbum; s: UploadState }) {
  const m = missingOf(a, s)
  const its = uploadable(a, s)
  const discs = new Set([...its.map((i) => i.meta?.disc ?? 1), ...m.slots.map(([d]) => d)])
  const no = (d: number, n?: number) => (n ? (discs.size > 1 ? `${d}.${n}` : String(n)) : '')
  const rows: { at: number; n: string; t: string; st: string; dim?: boolean }[] = [
    ...its.map((i) => ({ at: (i.meta?.disc ?? 1) * 1000 + (i.meta?.track ?? 999), n: no(i.meta?.disc ?? 1, i.meta?.track), t: i.meta?.title ?? i.name, st: WORD[i.state] ?? 'Ready' })),
    ...m.slots.map(([d, n]) => ({ at: d * 1000 + n, n: no(d, n), t: `Track ${n}`, st: a.resolved.missing ? 'Left out' : 'Missing', dim: true })),
  ].sort((x, y) => x.at - y.at)
  return rows.map((r, i) => (
    <div key={i} className={cx('ufl', r.dim && 'dim')}>
      <span style={discs.size > 1 ? { width: 34 } : undefined}>{r.n}</span>
      <span className="mm-1" style={{ flex: 1, minWidth: 0 }}>
        {r.t}
      </span>
      <span>{r.st}</span>
    </div>
  ))
}

/* ── Edit tags ──────────────────────────────────────── */

export function FormShell({ title, width, submit, onSubmit, onClose, children }: { title: string; width: number; submit: string; onSubmit: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <Popup label={title} scrim className="dsheet" onClose={onClose} style={{ zIndex: 5, top: 88, left: 0, right: 0, bottom: 'auto', margin: '0 auto', width, maxWidth: 'calc(100% - 48px)', height: 'auto', maxHeight: 'min(840px, calc(100% - 216px))', transformOrigin: '50% 40%' }}>
      <form
        className="edform"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        style={sx('flex: 1; min-height: 0; display: flex; flex-direction: column')}
      >
        <header style={sx('flex: none; display: flex; align-items: center; padding: 18px 16px 6px 28px')}>
          <h2 style={sx('flex: 1; margin: 0; font-size: 26px; font-weight: 400')}>{title}</h2>
          <Ib label="Close" icon="close" onClick={onClose} />
        </header>
        {children}
        <div style={sx('display: flex; justify-content: flex-end; gap: 12px; padding: 16px 28px 24px')}>
          <button type="button" className="chip" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="chip lead">
            {submit}
          </button>
        </div>
      </form>
    </Popup>
  )
}

function TagForm({ a, cat, onClose }: { a: UploadAlbum; cat: Catalogue | null; onClose: () => void }) {
  const { doc } = useGenres()
  const [f, setF] = useState({ album: a.title, artist: a.artist, year: a.year ? String(a.year) : '', genre: a.genre ?? '' })
  const [err, setErr] = useState('')
  const patch = (p: Partial<typeof f>) => (setErr(''), setF((x) => ({ ...x, ...p })))
  const known = cat ? [...libraryFacets(cat, doc).genres].sort((x, y) => x.localeCompare(y)) : []
  const genres = ['', ...new Set([...(a.genre ? [a.genre] : []), ...known])]
  const save = () => {
    if (!f.album.trim() || !f.artist.trim()) return setErr('The album and its artist can’t be empty.')
    if (f.year && f.year.length !== 4) return setErr('Write the year with four digits.')
    void editAlbum(a.key, { album: f.album, albumArtist: f.artist, year: f.year ? Number(f.year) : null, genre: f.genre || null })
    onClose()
  }
  return (
    <FormShell title="Edit tags" width={560} submit="Save" onSubmit={save} onClose={onClose}>
      <div style={sx('padding: 18px 28px 8px; display: grid; gap: 20px')}>
        <Field label="Album" data-first bad={!!err && !f.album.trim()} value={f.album} onChange={(e) => patch({ album: e.target.value })} />
        <Field label="Album artist" bad={!!err && !f.artist.trim()} value={f.artist} onChange={(e) => patch({ artist: e.target.value })} />
        <div style={{ display: 'flex', gap: 12 }}>
          <Field label="Year" flex={1} inputMode="numeric" bad={err.includes('year')} value={f.year} onChange={(e) => patch({ year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
          <Select label="Genre" value={f.genre} options={genres.map((g) => ({ value: g, label: g || 'None' }))} onChange={(genre) => patch({ genre })} style={{ flex: 1.6 }} />
        </div>
        {err && (
          <p role="alert" style={sx('margin: 0 0 0 20px; color: var(--err); font-size: 15px')}>
            {err}
          </p>
        )}
      </div>
    </FormShell>
  )
}
