/**
 * The DJ as the UI sees it: where the run is (on / intro / session / song n of m), from the player queue.
 * The DJ itself lives in Ask Material Music (ask/AskPanel.tsx); there is no DJ screen.
 */
import { useMemo } from 'react'
import { djViewOf, useDj, type DjView } from './dj'
import { usePlayer } from './player'

export function useDjView(): DjView {
  const { run } = useDj()
  const p = usePlayer()
  const { queue, index, context } = p
  return useMemo(() => djViewOf(run, { queue, index, context }), [run, queue, index, context])
}
