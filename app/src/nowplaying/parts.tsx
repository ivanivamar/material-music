/**
 * Small helpers shared by the player bar, the full players and the mini player.
 */
import { useToast } from '../components/ui'
import { playerStore, usePlayer } from '../state/player'
import { useDjView } from '../state/djUi'

/** Play / pause, with a toast when there's nothing to play it on (no engine, not driving another device). */
export function usePlayPause() {
  const p = usePlayer()
  const toast = useToast()
  return () => {
    if (!playerStore.hasEngine() && !p.remote) {
      toast.show({ icon: 'alert', mutedIcon: true, text: 'The audio engine isn’t running.', meta: 'Reload the page' })
      return
    }
    playerStore.toggle()
  }
}

/** Shuffle / repeat aren't used by the DJ or a radio: why, for the disabled toggles. */
export function useFixedOrder(): string | null {
  const p = usePlayer()
  const dj = useDjView().on
  if (dj) return 'Not used by the DJ'
  if (p.context?.kind === 'radio') return 'Not used by the radio'
  return null
}

