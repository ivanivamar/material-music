/**
 * Upload (DS Upload boards): the page header with the batch line and a "drop more" strip; the release list
 * beside the inspector (DS UploadBatch). Dragging files anywhere over the page shows the drop overlay.
 * Nothing in the batch → one big drop zone. Below 980px (and on the phone) everything stacks in one column.
 */
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Button, PageHeader, StickyTitle, useToast } from '../../components/ui'
import { Icon } from '../../design/icons'
import { useLibrary } from '../../state/library'
import { addFiles, useUpload, type DroppedFile } from '../../state/upload'
import { batchView } from '../../state/uploadViews'
import { plural } from '../../state/views'
import { Inspector } from './Inspector'
import { ReleaseList } from './ReleaseList'

export function Upload() {
  const s = useUpload()
  const cat = useLibrary().data
  const pick = usePickers()
  const drag = useDropTarget(pick.add)
  const empty = s.albums.length === 0
  const view = batchView(s, cat)

  return (
    <div className={`sn-up-page ${empty ? 'is-empty' : ''}`} {...drag.handlers}>
      {empty ? (
        <EmptyState reading={s.reading} onFolders={pick.folders} onFiles={pick.files} />
      ) : (
        <>
          <StickyTitle title="Upload" sub={view.head}>
            <Button variant="outlined" size="sm" icon="create_new_folder" onClick={pick.folders}>
              Choose folders
            </Button>
          </StickyTitle>
          <PageHeader
            title="Upload"
            sub={view.head}
            actions={
              <div className="sn-dropstrip">
                <span className="ic">
                  <Icon name="upload" />
                </span>
                <span className="t">Drop more folders or files to add them to this batch</span>
                <Button variant="outlined" size="sm" onClick={pick.folders}>
                  Choose folders
                </Button>
              </div>
            }
          />
          {s.opus === false && (
            <div className="sn-banner" role="status">
              <Icon name="error" />
              <span>This browser can’t encode Opus, so tracks go up as FLAC only and the phone streams the FLAC. Chrome or Edge make the Opus copies.</span>
            </div>
          )}
          <div className="sn-up-body">
            <ReleaseList s={s} cat={cat} view={view} />
            <Inspector s={s} cat={cat} onPickMissing={pick.missing} />
          </div>
        </>
      )}
      {drag.info && <DropOverlay info={drag.info} />}
      {pick.inputs}
    </div>
  )
}

/* ── Empty state ────────────────────────────────────── */

function EmptyState({ reading, onFolders, onFiles }: { reading: number; onFolders: () => void; onFiles: () => void }) {
  return (
    <>
      <PageHeader title="Upload" sub="FLAC · tags and cover art are read from the files" />
      <div className="sn-dropzone">
        <div className="sn-drop-tile">
          <Icon name="upload" />
        </div>
        <h2>Drop albums, EPs and singles</h2>
        <p>Drop as many folders or files as you like. They’re sorted into releases by their tags, and releases with no problems are added to your library on their own.</p>
        <div className="sn-dropzone-actions">
          <Button variant="primary" icon="create_new_folder" onClick={onFolders}>
            Choose folders
          </Button>
          <Button variant="outlined" icon="audio_file" onClick={onFiles}>
            Choose files
          </Button>
        </div>
        <span className="sn-dropzone-hint">{reading > 0 ? `Reading ${plural(reading, 'file', 'files')}…` : 'One folder per release works best. Loose files are grouped by their tags.'}</span>
      </div>
    </>
  )
}

/* ── Drop overlay ───────────────────────────────────── */

interface DragInfo {
  folders: number
  files: number
}

function dropText({ folders, files }: DragInfo): string {
  const f = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
  if (!folders && !files) return 'Drop folders or files'
  if (!files) return `Drop ${f(folders, 'folder')}`
  if (!folders) return `Drop ${f(files, 'file')}`
  return `Drop ${f(folders, 'folder')} and ${f(files, 'file')}`
}

function DropOverlay({ info }: { info: DragInfo }) {
  return (
    <div className="sn-drop-overlay" aria-hidden>
      <div className="sn-drop-overlay-box">
        <div className="sn-drop-tile is-lit">
          <Icon name="upload" />
        </div>
        <div className="t">{dropText(info)}</div>
        <div className="s">They’ll be sorted into releases and added to the batch.</div>
      </div>
    </div>
  )
}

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

/**
 * Files dragged over the page → overlay; dropped → walked and added. While dragging, browsers only tell
 * an item's MIME type, not whether it's a folder: an item without a type is counted as a folder.
 */
function useDropTarget(add: (files: DroppedFile[]) => void) {
  const [info, setInfo] = useState<DragInfo | null>(null)
  const depth = useRef(0)

  // a file dropped outside the page must not navigate the app away
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])

  const isFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  const handlers = {
    onDragEnter: (e: DragEvent) => {
      if (!isFiles(e)) return
      e.preventDefault()
      depth.current++
      if (depth.current === 1) {
        const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file')
        const folders = items.filter((i) => !i.type).length
        setInfo({ folders, files: items.length - folders })
      }
    },
    onDragOver: (e: DragEvent) => {
      if (!isFiles(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    },
    onDragLeave: (e: DragEvent) => {
      if (!isFiles(e)) return
      if (--depth.current <= 0) {
        depth.current = 0
        setInfo(null)
      }
    },
    onDrop: (e: DragEvent) => {
      if (!isFiles(e)) return
      e.preventDefault()
      depth.current = 0
      setInfo(null)
      // entries must be taken synchronously, inside the event
      const entries = [...e.dataTransfer.items].map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null))
      const plain = [...e.dataTransfer.files]
      void (async () => {
        const out: DroppedFile[] = []
        if (entries.some(Boolean)) {
          for (const en of entries) if (en) await walk(en, out)
        } else for (const f of plain) out.push({ file: f, rel: f.name })
        add(out)
      })()
    },
  }
  return { info, handlers }
}

/* ── Pickers ────────────────────────────────────────── */

function usePickers() {
  const toast = useToast()
  const folderInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const missingInput = useRef<HTMLInputElement>(null)
  const target = useRef<string | null>(null)

  const add = (files: DroppedFile[], into?: string) => {
    void addFiles(files, into).then((r) => {
      if (!r.added && files.length) toast.show({ icon: 'alert', mutedIcon: true, text: into ? 'That file couldn’t be added.' : 'Nothing to add from that drop.', meta: 'FLAC files only' })
    })
  }
  const onPick = (e: FormEvent<HTMLInputElement>, into?: string) => {
    const input = e.currentTarget
    const files = [...(input.files ?? [])]
    add(
      files.map((f) => ({ file: f, rel: f.webkitRelativePath || f.name })),
      into,
    )
    input.value = ''
  }
  return {
    add: (files: DroppedFile[]) => add(files),
    folders: () => folderInput.current?.click(),
    files: () => fileInput.current?.click(),
    /** "Add missing file": the picked FLACs join this release */
    missing: (key: string) => {
      target.current = key
      missingInput.current?.click()
    },
    inputs: (
      <>
        <input ref={folderInput} type="file" hidden multiple onChange={(e) => onPick(e)} {...{ webkitdirectory: '', directory: '' }} />
        <input ref={fileInput} type="file" hidden multiple accept=".flac,audio/flac,image/jpeg,image/png,image/webp" onChange={(e) => onPick(e)} />
        <input ref={missingInput} type="file" hidden multiple accept=".flac,audio/flac" onChange={(e) => onPick(e, target.current ?? undefined)} />
      </>
    ),
  }
}
