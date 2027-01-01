/** What a mix is called, its colour and its card: Home and the mix pages share them. */
import { actions } from '../actions/actions'
import { PARTS, partOfHour } from '../lib/daymix'
import { mixDay } from '../lib/mixing'
import { go, mixHref } from '../shell/routes'
import { PART_HUE } from '../state/daymix'
import { playDiscovery, type DiscoveryMix } from '../state/discovery'
import { useDj } from '../state/dj'
import { useGenres } from '../state/genres'
import { useHistory } from '../state/history'
import { useLibrary, type Catalogue } from '../state/library'
import { useMadeForYou } from '../state/madeForYou'
import { playMix, useMixSet, type MixPlan } from '../state/mixes'
import { playerStore, usePlayer } from '../state/player'
import { DISCOVERY_TINT } from './DiscoveryCover'
import { Card } from './kit'
import { mixPic } from './pics'
import { topLook } from './TopPics'

/** The Day mix goes by its phrase, the Daily Mixes by number with their genre under it. */
export function mixText(m: MixPlan): [string, string] {
  if (m.kind === 'day') return [m.sub, `Day mix, until ${until()}`]
  if (m.kind === 'disc') return ['Discovery', `${m.trackIds.length} previews, new on Monday`]
  if (m.kind === 'daily') return [`Daily Mix ${m.n ?? 1}`, m.title]
  if (m.kind === 'deep') return ['Deep cuts', `${m.trackIds.length} songs you never played`]
  if (m.top) return [m.title, `Playlist of the ${m.kind}, ${m.trackIds.length} songs`]
  return [m.title, m.sub]
}
/** What it is called as a playlist of yours, without a date. */
export const mixSaveName = (m: MixPlan) => m.top?.saveAs ?? mixText(m)[0]
function until(): string {
  const part = PARTS.find((p) => p.id === partOfHour(new Date().getHours()))!
  return `${String(part.to % 24).padStart(2, '0')}:00`
}

/** The colour of the drawn covers; the others give off their first album's. */
export function mixTint(m: MixPlan): string | undefined {
  if (m.kind === 'day') return `oklch(.6 .12 ${PART_HUE[partOfHour(new Date().getHours())]})`
  if (m.top) return `oklch(.6 .12 ${topLook(m.top).hue})`
  return m.kind === 'disc' ? DISCOVERY_TINT : undefined
}

/** Today's mixes, the Day mix, the month's, the year's and Discovery first. */
export function useTodayMixes() {
  const { data } = useLibrary()
  const history = useHistory()
  const genres = useGenres()
  const dj = useDj()
  return useMadeForYou(useMixSet([data, history.plays, genres.doc, dj.doc.songPenalties, mixDay(Date.now()).key]))
}

export function MixCard({ c, m }: { c: Catalogue; m: MixPlan }) {
  const p = usePlayer()
  const current = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === m.id
  const [title, sub] = mixText(m)
  const play = () => (current ? playerStore.toggle() : m.kind === 'disc' ? void playDiscovery(m as DiscoveryMix) : playMix(m))
  return <Card title={title} sub={sub} pic={mixPic(c, m)} current={current} playing={current && p.playing} onOpen={() => go(mixHref(m.id))} onPlay={play} onMenu={m.kind === 'disc' ? undefined : (e) => actions.menu({ kind: 'mix', mixId: m.id }, e)} />
}
