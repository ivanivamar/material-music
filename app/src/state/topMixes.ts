/** The playlist of the month and of the year (lib/topLists.ts) as mixes, so Home, the mix page and the menus treat them like the others. */
import { mixDay, type MixPlan } from '../lib/mixing'
import { topLists, whyText, type TopList } from '../lib/topLists'
import { historyStore } from './history'
import { libraryStore } from './library'

export interface TopMix extends MixPlan {
  kind: 'month' | 'year'
  top: TopList
}

let memo: { key: unknown[]; out: TopMix[] } | null = null

/** The month first, then the year; made again at 06:00 and when the library or the plays before it change. */
export function topMixes(nowMs = Date.now()): TopMix[] {
  const c = libraryStore.get().data
  if (!c) return []
  const cut = mixDay(nowMs).start
  const plays = historyStore.get().plays // oldest first
  const at = plays.findIndex((p) => p.at * 1000 >= cut)
  const n = at < 0 ? plays.length : at
  const key = [c, cut, new Date(nowMs).getMonth(), n, plays[n - 1]?.at]
  if (memo && memo.key.every((k, i) => k === key[i])) return memo.out
  const { month, year } = topLists(c.tracks, plays.slice(0, n), nowMs, cut)
  const out = [month, year]
    .filter((l): l is TopList => !!l)
    .map((l): TopMix => ({ id: l.id, kind: l.kind, title: l.title, sub: `Playlist of the ${l.kind}`, why: whyText(l), hue: 0, coverAlbums: [], trackIds: l.trackIds, newCount: 0, top: l }))
  memo = { key, out }
  return out
}
