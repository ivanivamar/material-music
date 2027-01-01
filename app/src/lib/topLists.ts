/**
 * The playlist of the month and the playlist of the year (1 Jan 2027): the songs played most in that time, most played
 * first. Only the songs and the plays go in, so it can be tested on its own.
 *
 * They count the plays up to this morning's 06:00 (`cut`), like the mixes, so a list holds all day and is the same on
 * every device. The finished month stays until the new one has enough songs to be a playlist. The finished year stays all
 * January as well, when the new year's list would be January's own.
 */
export const MONTH_SIZE = 50
export const YEAR_SIZE = 100
/** different songs the new month or year needs before it takes over */
export const ENOUGH = 25
/** fewer than this is not a playlist */
const LEAST = 10

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

interface SongLike {
  id: string
  title: string
  duration?: number | null
}
interface PlayLike {
  /** Unix seconds */
  at: number
  trackId: string
}

export interface TopList {
  kind: 'month' | 'year'
  /** `month-2026-12`, `year-2026` */
  id: string
  /** "December", "2026" */
  title: string
  /** what it is called once saved: "December 2026", "Songs of 2026" */
  saveAs: string
  year: number
  /** 0 to 11; the year's list has none */
  month: number | null
  /** its month or year is over: it won't change any more */
  done: boolean
  /** "31 December" */
  lastDay: string
  trackIds: string[]
  /** plays in that month or year */
  plays: Record<string, number>
  /** the year's list: the month (0 to 11) each song was played most */
  best: Record<string, number>
}

function count(songs: Readonly<Record<string, SongLike>>, plays: readonly PlayLike[], year: number, month: number | null, now: number, cut: number): TopList {
  const from = new Date(year, month ?? 0, 1).getTime()
  const to = (month === null ? new Date(year + 1, 0, 1) : new Date(year, month + 1, 1)).getTime()
  const per = new Map<string, { n: number; first: number; months: number[] }>()
  for (const p of plays) {
    const ms = p.at * 1000
    if (ms < from || ms >= to || ms >= cut || !songs[p.trackId]) continue
    let e = per.get(p.trackId)
    if (!e) per.set(p.trackId, (e = { n: 0, first: p.at, months: [] }))
    e.n++
    e.first = Math.min(e.first, p.at)
    const m = new Date(ms).getMonth()
    e.months[m] = (e.months[m] ?? 0) + 1
  }
  const time = (id: string) => songs[id].duration ?? 0
  // as many plays: the longer song was heard for longer, then the one that came first
  const top = [...per].sort(([a, x], [b, y]) => y.n - x.n || time(b) - time(a) || x.first - y.first).slice(0, month === null ? YEAR_SIZE : MONTH_SIZE)
  const title = month === null ? `${year}` : MONTHS[month]
  const last = month === null ? 11 : month
  return {
    kind: month === null ? 'year' : 'month',
    id: month === null ? `year-${year}` : `month-${year}-${String(month + 1).padStart(2, '0')}`,
    title,
    saveAs: month === null ? `Songs of ${year}` : `${title} ${year}`,
    year,
    month,
    done: now >= to,
    lastDay: `${new Date(year, last + 1, 0).getDate()} ${MONTHS[last]}`,
    trackIds: top.map(([id]) => id),
    plays: Object.fromEntries(top.map(([id, e]) => [id, e.n])),
    best: month === null ? Object.fromEntries(top.map(([id, e]) => [id, e.months.reduce((b, n, m) => (n > (e.months[b] ?? 0) ? m : b), 0)])) : {},
  }
}

/** The new one once it has enough songs, else the finished one, else whatever there is. */
function pick(now: TopList, before: TopList, ready: boolean): TopList | null {
  if (ready && now.trackIds.length >= ENOUGH) return now
  const best = before.trackIds.length >= LEAST ? before : now
  return best.trackIds.length >= LEAST ? best : null
}

/** The month's and the year's list for now; either is null while there aren't enough plays. */
export function topLists(songs: Readonly<Record<string, SongLike>>, plays: readonly PlayLike[], nowMs: number, cutMs: number): { month: TopList | null; year: TopList | null } {
  const d = new Date(nowMs)
  const [y, m] = [d.getFullYear(), d.getMonth()]
  const before = new Date(y, m - 1, 1)
  return {
    month: pick(count(songs, plays, y, m, nowMs, cutMs), count(songs, plays, before.getFullYear(), before.getMonth(), nowMs, cutMs), true),
    year: pick(count(songs, plays, y, null, nowMs, cutMs), count(songs, plays, y - 1, null, nowMs, cutMs), m > 0),
  }
}

/** "31 plays"; in the year's list also when: "64 plays, most in May". */
export function playsText(l: TopList, id: string): string {
  const n = l.plays[id] ?? 0
  const text = `${n.toLocaleString('en-US')} ${n === 1 ? 'play' : 'plays'}`
  return l.kind === 'year' && l.best[id] !== undefined ? `${text}, most in ${MONTHS[l.best[id]]}` : text
}

/** The line on the card: "What you play most this month, led by Rotoscope". */
export function leadText(l: TopList, song: string): string {
  const s = [...song].length > 40 ? `${[...song].slice(0, 38).join('').trimEnd()}…` : song
  return `${l.done ? `What you played most in ${l.title}` : `What you play most this ${l.kind}`}, led by ${s}`
}
/** The line on its page. */
export const whyText = (l: TopList) => `The songs you ${l.done ? `played most in ${l.title}` : `play most this ${l.kind}`}, the most played first`
