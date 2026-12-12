/**
 * Saving Edit song info / Edit album info (lib/metaEdit.ts does the catalogue change). One toast:
 * "Saving…" → "Saved" with Undo, or the error. Goes through `updateCatalogue`, the same write chain
 * as Upload and Library health, so edits from the two devices and the importer merge.
 */
import type { useToast } from '../components/ui'
import { applyAlbumEdit, applyTrackEdit, restoreAlbum, restoreTrack, type AlbumField, type AlbumPatch, type TrackField, type TrackPatch } from '../lib/metaEdit'
import { genresStore } from '../state/genres'
import { libraryStore, type Track } from '../state/library'
import { updateCatalogue } from '../upload/driveWrite'

type Toast = ReturnType<typeof useToast>

const errText = (e: unknown) => (e as Error)?.message || 'Couldn’t save the change.'

export async function saveTrackInfo(toast: Toast, trackId: string, patch: TrackPatch): Promise<void> {
  const prev = libraryStore.get().data?.tracks[trackId]
  if (!prev) return
  const before = structuredClone(prev)
  const id = toast.show({ icon: 'sync', text: `Saving “${patch.title?.trim() || prev.title}”…`, duration: 0 })
  let fields: TrackField[] = []
  try {
    await updateCatalogue((c) => {
      fields = applyTrackEdit(c, trackId, patch)
    })
    if (!fields.length) return toast.update(id, { icon: 'check', text: 'Nothing changed.', duration: 2500 })
    toast.update(id, {
      icon: 'check',
      text: `Saved “${libraryStore.get().data?.tracks[trackId]?.title ?? before.title}”`,
      meta: 'ON EVERY DEVICE',
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: () =>
          void updateCatalogue((c) => restoreTrack(c, before, fields)).catch((e) => toast.show({ icon: 'alert', tone: 'danger', text: errText(e) })),
      },
    })
  } catch (e) {
    toast.update(id, { icon: 'alert', tone: 'danger', text: errText(e), meta: 'NOTHING WAS CHANGED', duration: 6000 })
  }
}

export interface AlbumSave extends AlbumPatch {
  /** genres set in the app (genres.json); undefined = unchanged, [] = back to automatic */
  genres?: string[]
}

export async function saveAlbumInfo(toast: Toast, albumId: string, patch: AlbumSave): Promise<void> {
  const data = libraryStore.get().data
  const prev = data?.albums[albumId]
  if (!data || !prev) return
  const before = structuredClone(prev)
  const beforeTracks: Track[] = Object.values(data.tracks)
    .filter((t) => t.albumId === albumId)
    .map((t) => structuredClone(t))
  const prevGenres = patch.genres !== undefined ? (genresStore.get().doc.albums[albumId]?.user ?? null) : undefined
  if (patch.genres !== undefined) genresStore.setAlbum(albumId, patch.genres.length ? patch.genres : null)
  const catalogueChange = patch.title !== undefined || patch.artists !== undefined || patch.year !== undefined
  const undoGenres = () => prevGenres !== undefined && genresStore.setAlbum(albumId, prevGenres)
  if (!catalogueChange) {
    if (patch.genres !== undefined) toast.show({ icon: 'check', text: `Saved “${prev.title}”`, action: { label: 'Undo', onClick: undoGenres } })
    return
  }
  const id = toast.show({ icon: 'sync', text: `Saving “${patch.title?.trim() || prev.title}”…`, duration: 0 })
  let fields: AlbumField[] = []
  let retagged = 0
  try {
    await updateCatalogue((c) => {
      const r = applyAlbumEdit(c, albumId, patch)
      fields = r.fields
      retagged = r.retagged.length
    })
    if (!fields.length && patch.genres === undefined) return toast.update(id, { icon: 'check', text: 'Nothing changed.', duration: 2500 })
    toast.update(id, {
      icon: 'check',
      text: `Saved “${libraryStore.get().data?.albums[albumId]?.title ?? before.title}”`,
      meta: retagged ? `AND THE ARTISTS OF ${retagged} ${retagged === 1 ? 'SONG' : 'SONGS'}` : 'ON EVERY DEVICE',
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: () => {
          undoGenres()
          if (fields.length) void updateCatalogue((c) => restoreAlbum(c, before, fields, beforeTracks)).catch((e) => toast.show({ icon: 'alert', tone: 'danger', text: errText(e) }))
        },
      },
    })
  } catch (e) {
    toast.update(id, { icon: 'alert', tone: 'danger', text: errText(e), meta: patch.genres !== undefined ? 'GENRES WERE SAVED, THE REST WASN’T' : 'NOTHING WAS CHANGED', duration: 6000 })
  }
}
