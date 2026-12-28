/** What you can say about a Discovery song: want it, follow its artist, not for me. Each tells you and can be undone. */
import type { useToast } from '../components/ui'
import { isAlbumWished, isFollowed, isWished, setAlbumWished, setFollowed, setNotForMe, setWished, type WishAlbum } from '../state/discovery'
import type { PreviewInfo } from '../state/previews'

type Toast = ReturnType<typeof useToast>

/** On the wishlist, alone or with its album. */
export const isWanted = (t: PreviewInfo) => isWished(t.dz) || isAlbumWished(t.albumDz)

export function toggleWish(toast: Toast, t: PreviewInfo) {
  if (isAlbumWished(t.albumDz)) return void toast.show({ text: `${t.title} is on your wishlist with its album` })
  const on = !isWished(t.dz)
  setWished(t, on)
  toast.show({ text: on ? `${t.title} is on your wishlist, in Releases` : `${t.title} is off your wishlist`, action: { label: 'Undo', onClick: () => setWished(t, !on) } })
}
export function toggleAlbumWish(toast: Toast, a: Omit<WishAlbum, 'at' | 'kind'>) {
  const on = !isAlbumWished(a.dz)
  setAlbumWished(a, on)
  toast.show({ text: on ? `${a.title} is on your wishlist, in Releases` : `${a.title} is off your wishlist`, action: { label: 'Undo', onClick: () => setAlbumWished(a, !on) } })
}
export function toggleFollow(toast: Toast, t: PreviewInfo) {
  const on = !isFollowed(t.artistDz)
  setFollowed(t, on)
  toast.show({ text: on ? `Following ${t.artist}, their releases will show in Releases` : `Unfollowed ${t.artist}` })
}
export function notForMe(toast: Toast, t: PreviewInfo) {
  setNotForMe(t, true)
  toast.show({ text: `${t.artist} won’t come up in Discovery again`, action: { label: 'Undo', onClick: () => setNotForMe(t, false) } })
}
