/**
 * Ask Sonnar state: which view the panel shows (start, thinking, chat, the DJ on air, DJ settings) and the
 * conversation. The panel itself is the desktop popup (nowPlaying panel = 'ask') or the phone sheet.
 */
import { useSyncExternalStore } from 'react'
import { nowPlayingStore } from '../state/nowPlaying'
import { PHONE_QUERY } from '../state/viewport'
import { onAccountReset } from '../state/session'
import { djStore } from '../state/dj'
import { playerStore } from '../state/player'
import { answer, steerDj, type AskMsg } from './answer'
import { newRecipe, removeConstraint, type MixRecipe, type RecipeLabel } from './mix'

export type AskMode = 'start' | 'thinking' | 'chat' | 'dj' | 'djsettings'

export interface AskState {
  mode: AskMode
  /** the chat (questions and answers) */
  chat: AskMsg[]
  /** what you said to the DJ and its answers, in this run */
  djTalk: AskMsg[]
  recipe: MixRecipe | null
  lastMixIds: string[]
  suggestionEpoch: number
}

let state: AskState = { mode: 'start', chat: [], djTalk: [], recipe: null, lastMixIds: [], suggestionEpoch: 0 }
const listeners = new Set<() => void>()
function set(patch: Partial<AskState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

const phone = () => window.matchMedia(PHONE_QUERY).matches
let seq = 0
let generation = 0
const msg = (m: Omit<AskMsg, 'id'>): AskMsg => ({ ...m, id: ++seq })

export const askStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  setMode(mode: AskMode) {
    set({ mode })
  },
  /** Open Ask Sonnar (the popup on desktop, the sheet on the phone); on the DJ while it plays. */
  open(mode?: AskMode) {
    set({ mode: mode ?? (djStore.get().run ? 'dj' : state.mode === 'dj' || state.mode === 'djsettings' ? 'start' : state.mode), suggestionEpoch: state.suggestionEpoch + 1 })
    if (phone()) nowPlayingStore.setAsk(true)
    else if (nowPlayingStore.get().panel !== 'ask') nowPlayingStore.togglePanel('ask')
  },
  close() {
    if (phone()) nowPlayingStore.setAsk(false)
    else nowPlayingStore.closePanel()
  },
  /** Play now on a queue Ask made. On the phone the sheet gets out of the way and the full player opens. */
  playSet(ids: string[], title: string) {
    playerStore.playQueue(ids, 0, { kind: 'queue', label: title })
    if (!phone()) return
    nowPlayingStore.setAsk(false)
    nowPlayingStore.open()
  },
  /** Start DJ / Talk to the DJ: Ask Sonnar on its DJ part */
  openDj() {
    askStore.open(djStore.get().run ? 'dj' : 'start')
  },
  newChat() {
    generation++
    set({ chat: [], recipe: null, lastMixIds: [], suggestionEpoch: state.suggestionEpoch + 1, mode: djStore.get().run ? 'dj' : 'start' })
  },
  /** Ask a question: a short thinking state, then the answer (a queue, a fact, a change to what plays next). */
  ask(text: string) {
    const q = text.trim()
    if (!q || state.mode === 'thinking') return
    const turn = ++generation
    set({ chat: [...state.chat, msg({ from: 'you', text: q })], mode: 'thinking' })
    window.setTimeout(() => {
      if (turn !== generation) return
      const a = answer(q, state.recipe ?? undefined, state.lastMixIds)
      set({ chat: [...state.chat, msg(a)], mode: 'chat', recipe: a.recipe ?? state.recipe, lastMixIds: a.card?.ids ?? state.lastMixIds })
    }, 700)
  },
  removeConstraint(label: RecipeLabel) {
    if (!state.recipe || state.mode === 'thinking') return
    const recipe = removeConstraint(state.recipe, label)
    const a = answer('Another one like it', recipe, state.lastMixIds)
    set({ chat: [...state.chat, msg({ from: 'you', text: `Remove ${label.text}` }), msg(a)], mode: 'chat', recipe: a.recipe ?? recipe, lastMixIds: a.card?.ids ?? state.lastMixIds })
  },
  refineMix(title: string, ids: string[]) {
    generation++
    const recipe = newRecipe(title, { title, ids: [...ids] })
    set({
      chat: [msg({ from: 'bot', text: `Start with the songs in ${title}. Tell me what you’d like to change.`, recipe, recipeLabels: [{ kind: 'source', text: `From ${title}` }] })],
      recipe,
      lastMixIds: [],
      mode: 'chat',
    })
    askStore.open('chat')
  },
  /** Talk to the DJ (typed, or a steer chip). */
  tellDj(text: string) {
    const q = text.trim()
    if (!q) return
    const reply = steerDj(q)
    set({ djTalk: [...state.djTalk, msg({ from: 'you', text: q }), msg({ from: 'dj', text: reply })] })
  },
  async startDj(opts: Parameters<typeof djStore.start>[0] = {}) {
    set({ djTalk: [] })
    const ok = await djStore.start(opts)
    if (ok && djStore.get().run) set({ mode: 'dj' })
    return ok
  },
  stopDj() {
    djStore.stop()
    set({ mode: 'start' })
  },
}

// the DJ stopping elsewhere (playing something else) takes the panel back to the start
djStore.subscribe(() => {
  if (!djStore.get().run && (state.mode === 'dj' || state.mode === 'djsettings')) set({ mode: 'start' })
})
onAccountReset(() => {
  generation++
  set({ mode: 'start', chat: [], djTalk: [], recipe: null, lastMixIds: [] })
})

export function useAsk(): AskState {
  return useSyncExternalStore(askStore.subscribe, askStore.get, askStore.get)
}
