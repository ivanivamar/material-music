/** What Home's pieces share: what a mix is made of, and whether the player is on something. */
import type { MouseEvent } from 'react'
import { actions } from '../actions/actions'
import { go, mixHref } from '../shell/routes'
import { playDiscovery, type DiscoveryMix } from '../state/discovery'
import type { Catalogue } from '../state/library'
import { playMix, type MixPlan } from '../state/mixes'
import { playerStore, usePlayer } from '../state/player'
import { Sym } from './kit'

/** Is the player on this, and does it play? */
export function useOn() {
  const p = usePlayer()
  return (kind: string, id: string) => {
    const current = p.index >= 0 && p.context?.kind === kind && p.context.id === id
    return { current, live: current && p.playing }
  }
}

export const PlayIcon = ({ live, size }: { live: boolean; size: number }) => <Sym name={live ? 'pause-fill' : 'play_arrow-fill'} size={size} />
export const playLabel = (live: boolean, name: string) => `${live ? 'Pause' : 'Play'} ${name}`

/** What a mix is made of, in a few words: who is in it, or why it exists. */
export function mixWho(c: Catalogue, m: MixPlan): string {
  if (m.kind === 'disc') return `${m.trackIds.length} songs you don’t have, from artists close to yours`
  if (m.kind === 'deep') return `${m.trackIds.length} songs you never played, by ${/play most/.test(m.why) ? 'the artists you play most' : 'the artists you have most of'}`
  if (m.kind === 'redis') return `${m.trackIds.length} songs ${m.sub.replace(/^Songs /, '')} and haven’t heard since`
  if (m.kind === 'daily') {
    const n = new Map<string, number>()
    for (const id of m.trackIds) {
      const a = c.tracks[id]?.artistId
      if (a) n.set(a, (n.get(a) ?? 0) + 1)
    }
    const names = [...n].sort((a, b) => b[1] - a[1]).map(([id]) => c.artists[id]?.name).filter(Boolean)
    return names.slice(0, 3).join(', ') + (names.length > 3 ? ' and more' : '')
  }
  return m.why.replace(/[.\s]+$/, '').replace(/'/g, '’')
}

export function useMix(m: MixPlan) {
  const p = usePlayer()
  const current = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === m.id
  return {
    live: current && p.playing,
    play: () => (current ? playerStore.toggle() : m.kind === 'disc' ? void playDiscovery(m as DiscoveryMix) : playMix(m)),
    open: () => go(mixHref(m.id)),
    menu: m.kind === 'disc' ? undefined : (e: MouseEvent) => (e.preventDefault(), actions.menu({ kind: 'mix', mixId: m.id }, e)),
  }
}
