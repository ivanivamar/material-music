/** What a DJ session started without choosing can be made of. */
import { DJ_TYPES, type DjType } from '../dj/engine'
import { djStore } from '../state/dj'

/** type, its name in the DJ panel, its short name in Settings */
export const MIXED: [Exclude<DjType, 'genre'>, string, string][] = [
  ['never', 'Songs you’ve never played', 'Never played'],
  ['forgotten', 'Forgotten songs', 'Forgotten'],
  ['new', 'New arrivals', 'New arrivals'],
]

/** Turn one on or off; the mix by genre is always there. */
export function toggleType(k: DjType) {
  const types = djStore.get().doc.prefs.types
  djStore.setPref('types', DJ_TYPES.filter((t) => t === 'genre' || (t === k ? !types.includes(k) : types.includes(t))))
}
