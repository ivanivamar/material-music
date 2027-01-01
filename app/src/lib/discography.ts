/**
 * An outside artist's releases in rows by type, for the popup (mm/GuestPopup.tsx). Pure (tests/discography.test.ts).
 *
 * Deezer says album, EP, single or compilation, but never live: that is read from the title.
 */
import type { DzDisc, DzKind } from './deezer'

type Disc = DzDisc['albums'][number]

const LIVE = [
  /[([][^)\]]*\blive\b/i, // "Album (Live)", "Album [Recorded Live in Paris]"
  /\blive (at|in|from|sessions?|album|ep|tour|\d{2,4})\b/i,
  /(^|[-–—:,|]\s*)live\W*$/i, // "Live", "Album - Live"; not "Long Live"
  /\bunplugged\b|\b(in|en) concert\b|\ben (vivo|directo|concierto)\b|\bao vivo\b|\bdal vivo\b/i,
  /(?<!ド)ライ[ブヴ]/, // not ドライブ, "drive"
]
export const isLiveTitle = (t: string) => LIVE.some((r) => r.test(t.normalize('NFKC')))

const KIND: Record<DzKind, string> = { album: 'Album', ep: 'EP', single: 'Single', compile: 'Compilation' }

/** "Album" · "EP" · "Live album" · "Live EP" */
export function kindWord(a: { t: string; type: DzKind }): string {
  const word = KIND[a.type] ?? 'Album'
  return isLiveTitle(a.t) ? `Live ${word === 'EP' ? word : word.toLowerCase()}` : word
}

/** Rows with something in them, each newest first. A release is in one row only; live comes before its type. */
export function byType(albums: Disc[]): { title: string; live: boolean; list: Disc[] }[] {
  const of = (type: DzKind) => albums.filter((a) => (a.type in KIND ? a.type : 'album') === type && !isLiveTitle(a.t))
  return [
    { title: 'Albums', live: false, list: of('album') },
    { title: 'EPs', live: false, list: of('ep') },
    { title: 'Singles', live: false, list: of('single') },
    { title: 'Live', live: true, list: albums.filter((a) => isLiveTitle(a.t)) },
    { title: 'Compilations', live: false, list: of('compile') },
  ]
    .filter((r) => r.list.length)
    .map((r) => ({ ...r, list: [...r.list].sort((a, b) => b.date.localeCompare(a.date)) }))
}
