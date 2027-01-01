/** The list behind the DJ's recap of the year, while it is its season and there is enough to look back at. */
import { RECAP_LEAST, recapYear } from '../dj/recap'
import type { TopList } from '../lib/topLists'
import { useHistory } from './history'
import { useLibrary } from './library'
import { topMixes } from './topMixes'

export function recapList(nowMs = Date.now()): TopList | null {
  const year = recapYear(nowMs)
  if (year === null) return null
  const top = topMixes(nowMs).find((m) => m.kind === 'year')?.top
  return top && top.year === year && top.trackIds.length >= RECAP_LEAST && top.plays[top.trackIds[0]] >= 3 ? top : null
}

export function useRecap(): TopList | null {
  useLibrary()
  useHistory()
  return recapList()
}
