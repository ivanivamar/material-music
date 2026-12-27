/** What the Downloads page and its rows' menu share. */
import type { useToast } from '../components/ui'
import { removeItem, type DownloadItem } from '../state/downloadItems'
import { downloadsStore } from '../state/downloads'
import type { Catalogue } from '../state/library'
import { playlistsStore } from '../state/playlists'
import { fmtBytes } from '../state/views'
import type { Pic } from './kit'
import { artPic, coverPic, playlistPic } from './pics'
import { songsN } from './rows'

export function itemPic(c: Catalogue, it: DownloadItem): Pic {
  if (it.kind === 'all') return { icon: 'library_music' }
  if (it.kind === 'artist') return artPic(c, c.artists[it.id])
  if (it.kind === 'playlist') {
    const p = playlistsStore.get().byId.get(it.id)
    return p ? playlistPic(c, p) : { icon: 'queue_music' }
  }
  return coverPic(c.albums[it.kind === 'track' ? c.tracks[it.id]?.albumId : it.id]?.cover)
}

export const itemSub = (it: DownloadItem) => (it.kind === 'track' ? `Song, ${it.by}` : `${it.by}, ${songsN(it.tracks.length)}`)

/** Take it off the phone, or stop getting it, with an Undo (the phone waits for it before it deletes anything). */
export function removeDownload(toast: ReturnType<typeof useToast>, it: DownloadItem) {
  const before = downloadsStore.get().prefs
  const freed = removeItem(it)
  toast.show({
    text: !it.complete ? `${it.title} cancelled` : freed ? `${it.title} removed, ${fmtBytes(freed)} freed` : `${it.title} removed`,
    action: { label: 'Undo', onClick: () => downloadsStore.restore(before) },
  })
}
