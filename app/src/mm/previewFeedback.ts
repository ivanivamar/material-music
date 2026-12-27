/** What you can say about a Discovery song: want it, follow its artist, not for me. Each tells you and can be undone. */
import type { useToast } from '../components/ui'
import { isFollowed, isWished, setFollowed, setNotForMe, setWished } from '../state/discovery'
import type { PreviewInfo } from '../state/previews'

type Toast = ReturnType<typeof useToast>

export function toggleWish(toast: Toast, t: PreviewInfo) {
  const on = !isWished(t.dz)
  setWished(t, on)
  toast.show({ text: on ? `${t.title} is on your wishlist` : `${t.title} is off your wishlist`, action: { label: 'Undo', onClick: () => setWished(t, !on) } })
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
