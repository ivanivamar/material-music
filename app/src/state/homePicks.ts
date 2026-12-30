/**
 * What Home brings back (30 Dec 2026): albums you haven't heard in a while, each with the reason in words, and albums
 * you own and never played. Only the catalogue, the plays and the hearts go in, so it can be tested on its own.
 * Every pick changes once a day and stays put in between.
 */
interface AlbumLike {
  id: string
  addedAt: string
}
interface TrackLike {
  id: string
  albumId: string
}
interface CatalogueLike {
  albums: Record<string, AlbumLike>
  tracks: Record<string, TrackLike>
}
interface PlayLike {
  at: number
  trackId: string
}

export interface ComeBack {
  albumId: string
  why: string
  /** the same in a few words, for the phone */
  short: string
}

const DAY = 86_400
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const say = (n: number) => NUMBERS[n] ?? n.toLocaleString('en-US')
const Say = (n: number) => say(n)[0].toUpperCase() + say(n).slice(1)
const songs = (n: number) => (n === 1 ? 'song' : 'songs')

/** "in May", with its year when that May is not the last one. */
function when(sec: number, now: number): string {
  const d = new Date(sec * 1000)
  const months = (new Date(now * 1000).getFullYear() - d.getFullYear()) * 12 + new Date(now * 1000).getMonth() - d.getMonth()
  return MONTHS[d.getMonth()] + (months >= 12 ? ` ${d.getFullYear()}` : '')
}
/** "autumn 2026": December belongs to the winter that follows. */
function season(sec: number): string {
  const d = new Date(sec * 1000)
  const m = d.getMonth()
  return `${['winter', 'spring', 'summer', 'autumn'][Math.floor(((m + 1) % 12) / 3)]} ${m === 11 ? d.getFullYear() + 1 : d.getFullYear()}`
}
const dayKey = (now: number) => {
  const d = new Date(now * 1000)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}
function rank(day: string, id: string): number {
  let h = 2166136261
  for (const ch of `${day}|${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995)
  return (h ^ (h >>> 15)) >>> 0
}
const shuffledFor = <T,>(list: T[], day: string, id: (x: T) => string) => [...list].sort((a, b) => rank(day, id(a)) - rank(day, id(b)))

interface Heard {
  album: AlbumLike
  tracks: string[]
  plays: number[]
  /** songs of it that were played at all */
  known: Set<string>
}

/** Why this album, now. `kind` keeps two of the same apart. */
function reason(h: Heard, liked: ReadonlySet<string>, yearTop: Map<number, string>, now: number): { kind: string; why: string; short: string } {
  const n = h.tracks.length
  const total = h.plays.length
  const last = h.plays[total - 1]
  const lastIn = when(last, now)
  const known = h.known.size
  const hearts = h.tracks.filter((t) => liked.has(t)).length

  if (n >= 4 && known === 1 && total >= 3) return { kind: 'one', why: 'You keep going back to one song and never heard the rest', short: 'You only play one song' }
  if (n >= 4 && known <= 3 && known < n / 2 && total <= known + 2) {
    const added = Date.parse(h.album.addedAt) / 1000
    const right = added && h.plays[0] - added < 21 * DAY && h.plays[0] >= added - DAY
    return { kind: 'stopped', why: right ? `You added it in ${when(added, now)} and stopped after ${say(known)} ${songs(known)}` : `You stopped after ${say(known)} ${songs(known)}, in ${lastIn}`, short: `Stopped after ${say(known)} ${songs(known)}` }
  }
  const year = new Date(last * 1000).getFullYear()
  if (yearTop.get(year) === h.album.id && year < new Date(now * 1000).getFullYear()) return { kind: 'year', why: `Your most played album of ${year}, last heard in ${lastIn}`, short: `Your top album of ${year}` }
  if (n >= 3 && hearts === n) return { kind: 'all', why: `You liked every song on it, last heard in ${lastIn}`, short: 'You liked every song' }
  if (hearts && n - known >= 2) return { kind: 'hearts', why: `${Say(hearts)} ${songs(hearts)} liked, ${say(n - known)} still waiting`, short: `${Say(hearts)} liked, ${say(n - known)} still waiting` }
  // most of its plays in one season, or in one month
  const top = (key: (sec: number) => string) => {
    const m = new Map<string, { n: number; at: number }>()
    for (const p of h.plays) {
      const e = m.get(key(p))
      if (e) e.n++
      else m.set(key(p), { n: 1, at: p })
    }
    return [...m.values()].sort((a, b) => b.n - a.n)[0]
  }
  const month = top((s) => `${new Date(s * 1000).getFullYear()}-${new Date(s * 1000).getMonth()}`)
  if (total >= 2 * n && total >= 12 && month.n >= total * 0.6) {
    const m = when(month.at, now)
    return m === lastIn ? { kind: 'repeat', why: `On repeat in ${m}, quiet ever since`, short: `On repeat in ${m}` } : { kind: 'repeat', why: `On repeat in ${m}, last heard in ${lastIn}`, short: `On repeat in ${m}` }
  }
  const best = top(season)
  if (total >= 15 && best.n >= total * 0.6) return { kind: 'season', why: `${best.n.toLocaleString('en-US')} plays in ${season(best.at)}, and not one since ${lastIn}`, short: `${best.n.toLocaleString('en-US')} plays, none since ${lastIn}` }
  if (total >= 2) return { kind: 'plain', why: `${Say(total)} plays, the last one in ${lastIn}`, short: `${Say(total)} plays, last in ${lastIn}` }
  return { kind: 'plain', why: `You heard one song of it, in ${lastIn}`, short: `One song heard, in ${lastIn}` }
}

/**
 * Albums not heard for a month (two weeks while the history is young), the ones you played most first among a daily
 * pick, and no two of a kind side by side when it can be helped.
 */
export function comeBack(c: CatalogueLike, plays: readonly PlayLike[], liked: ReadonlySet<string>, nowMs: number, max = 36): ComeBack[] {
  const now = Math.floor(nowMs / 1000)
  const day = dayKey(now)
  const tracks = new Map<string, string[]>()
  for (const t of Object.values(c.tracks)) {
    const l = tracks.get(t.albumId)
    if (l) l.push(t.id)
    else tracks.set(t.albumId, [t.id])
  }
  const heard = new Map<string, Heard>()
  const years = new Map<number, Map<string, number>>()
  for (const p of [...plays].sort((a, b) => a.at - b.at)) {
    const id = c.tracks[p.trackId]?.albumId
    const album = id ? c.albums[id] : undefined
    if (!album) continue
    let h = heard.get(album.id)
    if (!h) heard.set(album.id, (h = { album, tracks: tracks.get(album.id) ?? [], plays: [], known: new Set() }))
    h.plays.push(p.at)
    h.known.add(p.trackId)
    const y = new Date(p.at * 1000).getFullYear()
    const per = years.get(y) ?? new Map<string, number>()
    years.set(y, per.set(album.id, (per.get(album.id) ?? 0) + 1))
  }
  const yearTop = new Map([...years].map(([y, per]) => [y, [...per].sort((a, b) => b[1] - a[1])[0][0]]))

  let stale: Heard[] = []
  for (const days of [30, 21, 14]) {
    stale = [...heard.values()].filter((h) => h.plays[h.plays.length - 1] < now - days * DAY)
    if (stale.length >= 6) break
  }
  const pool = stale.sort((a, b) => b.plays.length - a.plays.length).slice(0, max * 2)
  const left = shuffledFor(pool, day, (h) => h.album.id)
    .slice(0, max)
    .map((h) => ({ albumId: h.album.id, ...reason(h, liked, yearTop, now) }))
  // spread the kinds out
  const out: typeof left = []
  while (left.length) {
    const near = new Set(out.slice(-2).map((x) => x.kind))
    const i = left.findIndex((x) => !near.has(x.kind))
    out.push(...left.splice(Math.max(0, i), 1))
  }
  return out.map(({ albumId, why, short }) => ({ albumId, why, short }))
}

/** Every album without a single play, in the day's order; the ones added last (`last`) go to the end, they have their own place on Home. */
export function neverPlayed(c: CatalogueLike, plays: readonly PlayLike[], nowMs: number, last: ReadonlySet<string> = new Set()): string[] {
  const heard = new Set<string>()
  for (const p of plays) {
    const id = c.tracks[p.trackId]?.albumId
    if (id) heard.add(id)
  }
  const has = new Set(Object.values(c.tracks).map((t) => t.albumId))
  const ids = shuffledFor(Object.keys(c.albums).filter((id) => !heard.has(id) && has.has(id)), dayKey(Math.floor(nowMs / 1000)), (x) => x)
  return [...ids.filter((id) => !last.has(id)), ...ids.filter((id) => last.has(id))]
}

/** "today", "yesterday", "on 26 December", with the year when it isn't this one's. */
export function addedOn(iso: string, nowMs: number): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date(nowMs)
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000)
  if (days <= 0) return 'added today'
  if (days === 1) return 'added yesterday'
  return `added on ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`}`
}
