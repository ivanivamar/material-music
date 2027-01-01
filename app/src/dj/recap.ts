/**
 * The DJ's recap of the year (1 Jan 2027): the songs played most, with a few added lately in between. Pure, so it can be
 * tested on its own (tests/dj-recap.test.ts); state/recap.ts gives it the year's list.
 *
 * It is there from 18 December to 31 January, and is then what the DJ plays when nothing is chosen. The first session
 * opens with the song of the year. The rest comes from the 24 most played that the run hasn't used yet, so a long run
 * slowly goes further down the list, and starts over when it ends.
 *
 * The words never say how many songs a session has or count down (Ivan doesn't want to know), and never "all year": the
 * history of 2026 only starts in October.
 */
import { isNew, MAX_SIZE, MIN_SIZE, type DjLibrary, type DjTrack, type Rng, type SessionPlan } from './engine.ts'
import type { TopList } from '../lib/topLists.ts'

const HEAD = 24
/** fewer played songs than this is not a recap */
export const RECAP_LEAST = 12
/** where the songs added lately go */
const NEW_AT = [2, 5]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The year the recap is about on this day, or null outside its season. */
export function recapYear(now: number): number | null {
  const d = new Date(now)
  if (d.getMonth() === 0) return d.getFullYear() - 1
  return d.getMonth() === 11 && d.getDate() >= 18 ? d.getFullYear() : null
}

export interface RecapPlan extends SessionPlan {
  /** why each song is there: "59 plays", "added in December" */
  why: Record<string, string>
}

interface RecapContext {
  used: ReadonlySet<string>
  lastSongs?: readonly string[]
  /** number of this session in the run (1-based) */
  n: number
  rng?: Rng
}

export function buildRecap(lib: DjLibrary, top: TopList, ctx: RecapContext): RecapPlan | null {
  const rng = ctx.rng ?? Math.random
  const plays = (t: DjTrack) => top.plays[t.id] ?? 0
  const can = new Map(lib.tracks.map((t) => [t.id, t]))
  const ranked = top.trackIds.map((id) => can.get(id)).filter((t): t is DjTrack => !!t)
  if (ranked.length < MIN_SIZE) return null
  let left = ranked.filter((t) => !ctx.used.has(t.id))
  if (left.length < MIN_SIZE) {
    // the list is through: from the top again, without what has just played
    left = ranked.filter((t) => !ctx.lastSongs?.includes(t.id))
    if (left.length < MIN_SIZE) left = ranked
  }
  const head = left.slice(0, HEAD)
  const best = new Set(ranked.slice(0, HEAD).map((t) => t.id))
  const late = (days: number) => lib.tracks.filter((t) => isNew(t, lib.now, days) && !best.has(t.id) && !ctx.used.has(t.id) && !ctx.lastSongs?.includes(t.id))
  let fresh = late(45)
  if (fresh.length < NEW_AT.length) fresh = late(90)

  // the most played more often than the rest, songs skipped early less
  const order = (ts: DjTrack[], w: (t: DjTrack) => number) => ts.map((t) => ({ t, w: w(t) * (t.penalty ? 0.3 : 1) * (0.35 + rng()) })).sort((a, b) => b.w - a.w).map((x) => x.t)
  const tops = order(head, (t) => Math.sqrt(1 + plays(t)))
  const news = order(fresh, () => 1)

  const size = MIN_SIZE + Math.floor(rng() * (MAX_SIZE - MIN_SIZE + 1))
  const out: DjTrack[] = []
  const added = new Set<string>()
  const opens = !ctx.used.has(ranked[0].id)
  if (opens) out.push(...tops.splice(tops.indexOf(ranked[0]), 1))
  while (out.length < size && (tops.length || news.length)) {
    const isLate = (NEW_AT.includes(out.length) && news.length > 0) || !tops.length
    const from = isLate ? news : tops
    const near = new Set(out.slice(-4).map((t) => t.artistId))
    const last = out.at(-1)?.artistId
    let i = from.findIndex((t) => !near.has(t.artistId))
    if (i < 0) i = from.findIndex((t) => t.artistId !== last)
    if (i < 0) i = 0
    const [t] = from.splice(i, 1)
    if (out.some((x) => x.id === t.id)) continue
    if (isLate) added.add(t.id)
    out.push(t)
  }

  const lead = plays(ranked[0]) > plays(ranked[1]) ? ranked[0].id : null
  const why: Record<string, string> = {}
  for (const t of out) {
    const n = plays(t)
    if (added.has(t.id) || !n) why[t.id] = `added in ${MONTHS[new Date(t.addedAt).getMonth()]}`
    else why[t.id] = `${n.toLocaleString('en-US')} ${n === 1 ? 'play' : 'plays'}${t.id === lead ? ', your most played' : ''}`
  }
  return { theme: { kind: 'recap' }, songs: out.map((t) => t.id), title: `Your ${top.year}`, line: words(out, added, top, lib.now, ctx.n, lead, opens), note: null, features: [], why }
}

function words(songs: DjTrack[], added: Set<string>, top: TopList, now: number, n: number, lead: string | null, opens: boolean): string {
  const d = new Date(now)
  const [first] = songs
  if (opens) {
    const times = (top.plays[first.id] ?? 0).toLocaleString('en-US')
    const most = lead ? 'more than anything else' : 'and nothing more than that'
    // short enough for the three lines of the phone's player
    return `${d.getMonth() === 0 && d.getDate() <= 10 ? 'Happy New Year' : `Here's your ${top.year}`}. You played this one ${times} times, ${most}.`
  }
  const start = `Starting with ${first.artist}.`
  const fresh = added.size > 0
  // the month most of these belong to, when there is one
  const months = songs.filter((t) => !added.has(t.id)).map((t) => top.best[t.id])
  const of = (m: number) => months.filter((x) => x === m).length
  const month = months.reduce((a, m) => (of(m) > of(a) ? m : a), months[0])
  const lines = [
    `More of what you couldn't stop playing${fresh ? ', and something you only added lately' : ''}. ${start}`,
    `These songs made your ${top.year}${fresh ? ', with something new in between' : ''}. ${start}`,
    months.length && of(month) >= months.length * 0.6 ? `You played most of these in ${MONTHS[month]}. ${start}` : `Songs you kept coming back to in ${top.year}. ${start}`,
  ]
  return lines[n % lines.length]
}
