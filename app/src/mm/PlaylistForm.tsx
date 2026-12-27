/** Edit playlist (name, description, cover) and New playlist. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { actions } from '../actions/actions'
import { createPlaylist } from '../actions/ops'
import { useToast } from '../components/ui'
import { useLibrary, type Catalogue } from '../state/library'
import { playlistInfo } from '../state/playlistViews'
import { playlistsStore, usePlaylists, type Playlist } from '../state/playlists'
import { useSession } from '../state/session'
import { Area, Field } from './Field'
import { FieldError, FieldHint, FormCover, FormShell } from './Form'
import { Picture, Sym, cx, sx, type Pic } from './kit'

export const NAME_MAX = 120
const DESC_MAX = 300
const same = (a: string, b: string) => a.normalize('NFC').trim().toLowerCase() === b.normalize('NFC').trim().toLowerCase()

/** What is wrong with a playlist's name, or ''. */
export function nameError(name: string, list: Playlist[], own?: string): string {
  if (!name.trim()) return 'Give it a name.'
  return list.some((p) => p.id !== own && same(p.name, name)) ? 'You already have a playlist with that name.' : ''
}

/** Covers of the different albums these songs are on, in order. */
export function coversOf(c: Catalogue, ids: string[], max: number): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    const al = c.albums[c.tracks[id]?.albumId ?? '']
    if (!al?.cover || seen.has(al.cover)) continue
    seen.add(al.cover)
    out.push({ id: al.cover, title: al.title })
    if (out.length === max) break
  }
  return out
}

/** Fit a picked image into a 600px square JPEG (centre crop), like the album covers. */
async function squareJpeg(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const side = Math.min(bmp.width, bmp.height)
  const out = Math.min(600, side)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = out
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out)
  bmp.close()
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that image.'))), 'image/jpeg', 0.9))
}

type Cover = { fileId: string | null } | { blob: Blob; url: string }

export function EditPlaylist({ playlistId }: { playlistId: string }) {
  const p = usePlaylists().byId.get(playlistId)
  const { data } = useLibrary()
  return p && data ? <EditForm p={p} c={data} /> : null
}

function EditForm({ p, c }: { p: Playlist; c: Catalogue }) {
  const toast = useToast()
  const { list } = usePlaylists()
  const session = useSession()
  const online = session.status === 'signed-in' && navigator.onLine
  const [name, setName] = useState(p.name)
  const [desc, setDesc] = useState(p.description)
  const [cover, setCover] = useState<Cover>({ fileId: p.cover })
  const [err, setErr] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const close = () => actions.closeDialog()

  const [ids] = useState(() => playlistInfo(c, p).ids)
  const albums = useMemo(() => coversOf(c, ids, 5), [c, ids])
  const four: Pic = { mosaic: useMemo(() => coversOf(c, ids, 4).map((x) => x.id), [c, ids]), icon: 'queue_music' }
  // a picture of your own, the one it has now or one just chosen
  const [mine, setMine] = useState<Cover | null>(() => (p.cover && !albums.some((a) => a.id === p.cover) ? { fileId: p.cover } : null))
  const picOf = (x: Cover): Pic => ('blob' in x ? { src: x.url } : x.fileId ? { fileId: x.fileId, v: x.fileId === p.cover ? p.stamps.cover : undefined } : four)
  const url = mine && 'blob' in mine ? mine.url : null
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  const choose = async (f: File | undefined) => {
    if (!f) return
    try {
      const blob = await squareJpeg(f)
      const next = { blob, url: URL.createObjectURL(blob) }
      setMine(next)
      setCover(next)
    } catch {
      toast.show({ icon: 'alert', tone: 'danger', text: 'That image couldn’t be read.' })
    }
  }
  const save = () => {
    const bad = nameError(name, list, p.id)
    if (bad) return setErr(bad)
    const old = { name: p.name, description: p.description, cover: p.cover }
    const isNew = 'blob' in cover
    const changed = !same(old.name, name) || old.name !== name.trim() || old.description !== desc.trim() || (!isNew && cover.fileId !== old.cover)
    playlistsStore.rename(p.id, name)
    playlistsStore.setDescription(p.id, desc)
    if (!isNew) playlistsStore.setCoverFile(p.id, cover.fileId)
    close()
    if (isNew) {
      const id = toast.show({ icon: 'upload', text: `Uploading the cover of ${name.trim()}…`, duration: 0 })
      playlistsStore
        .setCover(p.id, cover.blob)
        .then(() => toast.update(id, { icon: 'check', text: `${name.trim()} saved`, duration: 3000 }))
        .catch(() => toast.update(id, { icon: 'alert', tone: 'danger', text: 'The cover couldn’t be uploaded to Drive. Try again when you’re online.', duration: 6000 }))
    } else if (changed)
      toast.show({
        icon: 'check',
        text: `${name.trim()} saved`,
        action: {
          label: 'Undo',
          onClick: () => {
            playlistsStore.rename(p.id, old.name)
            playlistsStore.setDescription(p.id, old.description)
            playlistsStore.setCoverFile(p.id, old.cover)
          },
        },
      })
  }
  const tile = (key: string, label: string, x: Cover) => {
    const on = 'blob' in x ? x === cover : !('blob' in cover) && cover.fileId === x.fileId
    return (
      <button key={key} type="button" className={cx('ecov', on && 'on')} onClick={() => setCover(x)} aria-label={label} title={label} aria-pressed={on}>
        <Picture pic={picOf(x)} r="18px" style={{ width: 76, height: 76 }} />
      </button>
    )
  }
  return (
    <FormShell title="Edit playlist" width={680} submit="Save" onSubmit={save} onClose={close}>
      <FormCover cover={<Picture pic={picOf(cover)} r="24px" />}>
        <Field label="Name" data-first bad={!!err} value={name} maxLength={NAME_MAX} onChange={(e) => (setErr(''), setName(e.target.value))} />
        <FieldError>{err}</FieldError>
        <Area label="Description" box={{ marginTop: 20 }} value={desc} maxLength={DESC_MAX} onChange={(e) => setDesc(e.target.value)} />
        <p style={sx('margin: 6px 4px 0; text-align: right; color: var(--q); font-size: 14px')}>
          {desc.length} of {DESC_MAX}
        </p>
      </FormCover>
      <p id="covl" style={sx('margin: 24px 0 12px 4px; color: var(--q); font-size: 15px')}>
        Cover
      </p>
      <div role="group" aria-labelledby="covl" style={sx('display: flex; gap: 18px; padding: 6px 6px 10px')}>
        {tile('four', 'Four covers from its songs', { fileId: null })}
        {mine && tile('mine', 'Your image', mine)}
        {albums.slice(0, mine ? 4 : 5).map((a) => tile(a.id, a.title, { fileId: a.id }))}
        <button type="button" className="ecov add" disabled={!online} onClick={() => file.current?.click()} aria-label="Choose an image" title={online ? 'Choose an image' : 'Needs a connection to Drive'}>
          <Sym name="image" size={28} />
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void choose(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
    </FormShell>
  )
}

export function NewPlaylist({ trackIds, hint, open, name: initial }: { trackIds: string[]; hint: string; open: boolean; name?: string }) {
  const toast = useToast()
  const { data } = useLibrary()
  const { list } = usePlaylists()
  const [name, setName] = useState(initial ?? '')
  const [err, setErr] = useState('')
  const close = () => actions.closeDialog()
  const create = () => {
    const bad = nameError(name, list)
    if (bad) return setErr(bad)
    close()
    createPlaylist(toast, name.trim(), trackIds, open)
  }
  const covers = data ? coversOf(data, trackIds, 4).map((x) => x.id) : []
  return (
    <FormShell title="New playlist" width={560} submit={trackIds.length ? 'Create and add' : 'Create'} onSubmit={create} onClose={close}>
      <div style={sx('display: flex; gap: 20px; align-items: flex-start')}>
        <Picture pic={{ mosaic: covers, icon: 'queue_music' }} r="20px" style={{ width: 104, height: 104, flex: 'none' }} />
        <div style={{ flex: 1, minWidth: 0, paddingTop: 8 }}>
          <Field label="Name" data-first bad={!!err} value={name} maxLength={NAME_MAX} enterKeyHint="done" onChange={(e) => (setErr(''), setName(e.target.value))} />
          <FieldError>{err}</FieldError>
          {!err && <FieldHint>{trackIds.length ? `Adds ${hint}.` : 'Starts empty. Add songs from any album, or drag them here.'}</FieldHint>}
        </div>
      </div>
    </FormShell>
  )
}
