/** A release's words and picture, as the design says them. */
import { coverSrc } from '../pages/releases/parts'
import { typeWord } from '../pages/releases/relText'
import { formatTime } from '../components/ui'
import type { Catalogue } from '../state/library'
import { fmtRelDate, isOwned, type FeedItem } from '../state/releaseViews'
import type { Pic } from './kit'
import { agoText, songsN } from './rows'

export function relPic(it: FeedItem, c: Catalogue, px: 250 | 500 = 250): Pic {
  const own = isOwned(it.status) && it.match?.albumId ? c.albums[it.match.albumId]?.cover : null
  return own ? { fileId: own } : { src: coverSrc(it, px), icon: 'album' }
}

/** "12 songs, 46 min" · "1 song, 3:39" · "" while the songs aren't known */
export function songsText(it: FeedItem): string {
  const n = it.detail?.tracks.length ?? 0
  if (!n) return ''
  const len = it.detail!.length
  return [songsN(n), len ? (n === 1 ? formatTime(len) : `${Math.round(len / 60)} min`) : ''].filter(Boolean).join(', ')
}
export const relFactsText = (it: FeedItem) => [typeWord(it), songsText(it)].filter(Boolean).join(', ')
/** "22 December 2026" · "January 2027" */
export function fullDate(it: FeedItem): string {
  const [y, m, d] = it.rel.date.split('-').map(Number)
  if (!m) return fmtRelDate(it.rel.date)
  return new Date(y, m - 1, d || 1).toLocaleDateString('en-GB', { ...(d ? { day: 'numeric' } : null), month: 'long', year: 'numeric' })
}
export const whenText = (it: FeedItem) => (it.rel.date.split('-').length < 3 ? fullDate(it) : agoText(it.day))

export function relSay(it: FeedItem): { text: string; icon: string; on?: boolean; spin?: boolean } {
  if (it.status === 'new') return { text: 'New', icon: 'circle-fill', on: true }
  if (it.status === 'acq') return { text: 'Matching', icon: 'sync', spin: true }
  if (it.status === 'lib') return { text: 'In library', icon: 'library_add_check' }
  if (isOwned(it.status)) return { text: it.total ? `${it.have} of ${songsN(it.total)}` : songsN(it.have), icon: 'incomplete_circle' }
  return { text: 'Seen', icon: 'check' }
}
