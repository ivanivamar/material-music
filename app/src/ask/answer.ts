/**
 * Ask Sonnar's answers. Everything runs on the device, over your own library and listening history
 * (no service is asked): a request for music becomes a queue of 6 to 9 songs picked at random from what
 * matches (artists, genres, never played, not played in a while, new, liked, calm or lively by tempo);
 * a few questions about the library are answered from it; "What plays next" requests change the queue.
 * The DJ's steering ("Calmer", "Less <artist>", "Surprise me") goes to the DJ run.
 */
import { djLibrary, djStore } from '../state/dj'
import { orderForFlow, seeded, spreadArtists, isForgotten, isNever, isNew, isLiked, type DjTrack } from '../dj/engine'
import { libraryStore } from '../state/library'
import { historyStore } from '../state/history'
import { playerStore } from '../state/player'
import { periodStats, MONTHS } from '../state/stats'
import { fmtAdded } from '../state/views'
import { fold } from '../state/search'

export interface AskCard {
  title: string
  ids: string[]
  /** album cover file ids for the mosaic */
  covers: string[]
  seconds: number
}

export interface AskMsg {
  id: number
  from: 'you' | 'bot' | 'dj'
  text: string
  card?: AskCard
  /** follow-up suggestions */
  follow?: string[]
}

const has = (q: string, ...words: string[]) => words.some((w) => q.includes(w))
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** a short name for a queue, from the request */
function nameOf(text: string): string {
  const t = text.replace(/[.!?]+$/, '').replace(/^(play|give me|i want|make|put on|some)\s+/i, '').trim()
  const words = t.split(/[,;:]/)[0].split(/\s+/).slice(0, 4).join(' ')
  return titleCase(words.replace(/,$/, '')) || 'Your queue'
}

/** Pick 6 to 9 songs from a pool, spread over artists and ordered to flow. */
function pick(pool: DjTrack[]): DjTrack[] {
  const rng = seeded(Math.floor(Math.random() * 2 ** 31))
  const n = 6 + Math.floor(Math.random() * 4)
  const shuffled = pool.slice().sort(() => rng() - 0.5)
  const spread = spreadArtists(shuffled).slice(0, n)
  return orderForFlow(spread, rng)
}

function cardOf(title: string, songs: DjTrack[]): AskCard {
  const c = libraryStore.get().data
  const covers = [...new Set(songs.map((t) => c?.albums[t.albumId]?.cover).filter((x): x is string => !!x))].slice(0, 4)
  return { title, ids: songs.map((t) => t.id), covers, seconds: songs.reduce((s, t) => s + (t.duration || 0), 0) }
}

/** What a request for music asks for, and the matching songs. */
function mixFor(text: string): { pool: DjTrack[]; why: string[] } | null {
  const lib = djLibrary()
  if (!lib || !lib.tracks.length) return null
  const q = fold(text)
  let pool = lib.tracks
  const why: string[] = []
  // artists named in the request
  const artists = [...new Set(lib.tracks.map((t) => t.artistId))].filter((id) => {
    const name = lib.tracks.find((t) => t.artistId === id)?.artist ?? ''
    return name.length > 2 && q.includes(fold(name).trim())
  })
  if (artists.length) {
    pool = pool.filter((t) => artists.includes(t.artistId))
    why.push(`by ${[...new Set(pool.map((t) => t.artist))].join(' and ')}`)
  }
  // genres named in the request
  const genres = lib.genres.filter((g) => g.name.length > 2 && q.includes(fold(g.name).trim())).map((g) => g.key)
  if (genres.length) {
    pool = pool.filter((t) => t.gkeys.some((k) => genres.includes(k)))
    why.push(genres.map((k) => lib.genreByKey.get(k)?.name).join(' and '))
  }
  if (has(q, 'never played', 'never heard', 'not played yet', 'havent played', 'havent heard', 'unplayed')) {
    pool = pool.filter(isNever)
    why.push('you’ve never played')
  } else if (has(q, 'forgot', 'a while', 'long time', 'used to')) {
    pool = pool.filter((t) => isForgotten(t, lib.now))
    why.push('you haven’t played in months')
  }
  if (has(q, 'new ', 'newly', 'recent', 'added', 'this month')) {
    pool = pool.filter((t) => isNew(t, lib.now))
    why.push('added in the last month')
  }
  if (has(q, 'liked', 'favourite', 'favorite', 'love')) {
    pool = pool.filter(isLiked)
    why.push('you liked')
  }
  const calm = has(q, 'calm', 'quiet', 'slow', 'soft', 'rain', 'sleep', 'chill', 'relax', 'nothing too loud', 'gentle', 'mellow')
  const lively = has(q, 'energy', 'upbeat', 'fast', 'lively', 'workout', 'run', 'party', 'dance', 'loud')
  if (calm || lively) {
    const timed = pool.filter((t) => t.bpm)
    const fit = timed.filter((t) => (calm ? t.bpm! < 105 : t.bpm! > 118))
    if (fit.length >= 6) {
      pool = fit
      why.push(calm ? 'on the slower side' : 'with some pace')
    }
  }
  // skipped early lately: left out
  const fresh = pool.filter((t) => !t.penalty)
  if (fresh.length >= 6) pool = fresh
  return { pool, why }
}

/** The answer to a question in the chat. */
export function answer(text: string): Omit<AskMsg, 'id'> {
  const c = libraryStore.get().data
  const q = fold(text)
  const p = playerStore.get()
  const cur = p.index >= 0 && c ? c.tracks[p.queue[p.index]] : undefined

  // ── what plays next ──
  if (has(q, 'stop after this album', 'end after this album')) {
    if (!cur) return { from: 'bot', text: 'Nothing is playing right now.' }
    const rest = p.queue.slice(p.index + 1)
    const keep = rest.filter((id) => c?.tracks[id]?.albumId === cur.albumId)
    playerStore.splice(p.index + 1, p.queue.length, keep)
    return { from: 'bot', text: keep.length ? `Done. ${keep.length} more ${keep.length === 1 ? 'song' : 'songs'} from ${c?.albums[cur.albumId]?.title}, then it stops.` : 'Done. It stops after this song.' }
  }
  if (has(q, 'only hi res', 'only hires', 'only hi-res')) {
    const rest = p.queue.slice(p.index + 1)
    const keep = rest.filter((id) => {
      const t = c?.tracks[id]
      return t && ((t.flac?.bitDepth ?? 16) > 16 || (t.flac?.sampleRate ?? 44100) > 48000)
    })
    playerStore.splice(p.index + 1, p.queue.length, keep)
    return { from: 'bot', text: `Done. ${rest.length - keep.length} songs came out of the queue; ${keep.length} Hi-Res ${keep.length === 1 ? 'song stays' : 'songs stay'}.` }
  }
  if (has(q, 'more like this') && cur) {
    const lib = djLibrary()
    const t = lib?.byId.get(cur.id)
    if (lib && t) {
      const pool = lib.tracks.filter((x) => x.id !== t.id && (x.artistId === t.artistId || x.gkeys.some((k) => t.gkeys.includes(k))))
      const songs = pick(pool.length >= 6 ? pool : lib.tracks)
      playerStore.playNext(songs.map((s) => s.id))
      return { from: 'bot', text: `Coming up next: ${songs.length} songs close to ${cur.title}. They’re a surprise.`, follow: ['Only Hi-Res for the rest of the queue', 'Stop after this album'] }
    }
  }

  // ── questions about the library ──
  const askedAbout = c && Object.values(c.albums).find((a) => a.title.length > 2 && q.includes(fold(a.title).trim()))
  if (has(q, 'when did i add') && c) {
    const t = Object.values(c.tracks).find((x) => x.title.length > 2 && q.includes(fold(x.title).trim()))
    const a = askedAbout
    if (a) return { from: 'bot', text: `${a.title} came into your library on ${fmtAdded(a.addedAt)}.` }
    if (t) return { from: 'bot', text: `${t.title} came into your library on ${fmtAdded(t.addedAt)}.` }
    return { from: 'bot', text: 'I couldn’t find that album or song in your library.' }
  }
  if (has(q, 'play most', 'played most', 'most played', 'top songs') && c) {
    const m = MONTHS.findIndex((x) => q.includes(x.toLowerCase()))
    const now = new Date()
    const year = m > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear()
    const st = periodStats(c, historyStore.get().plays, { year, month: m >= 0 ? m : null })
    const top = st.topTracks.slice(0, 3)
    if (!top.length) return { from: 'bot', text: `No plays ${m >= 0 ? `in ${MONTHS[m]}` : `in ${year}`} yet.` }
    return { from: 'bot', text: `Most played ${m >= 0 ? `in ${MONTHS[m]} ${year}` : `in ${year}`}: ${top.map((r) => `${r.item.title} (${r.plays})`).join(', ')}.` }
  }
  if (has(q, 'what is', 'about', 'who is') && (q.includes('?') || has(q, 'what is', 'who is'))) {
    if (cur && (q.includes(fold(cur.title).trim()) || has(q, 'this song', 'this one'))) {
      const al = c?.albums[cur.albumId]
      return { from: 'bot', text: `I only know what’s in your library: ${cur.title} is by ${cur.artist}, on ${al?.title ?? 'an album'}${al?.year ? ` (${al.year})` : ''}. There are no notes on what it’s about.` }
    }
  }

  // ── a mix ──
  const m = mixFor(text)
  if (!m) return { from: 'bot', text: 'Your library is still loading. Try again in a moment.' }
  const lib = djLibrary()!
  const pool = m.pool.length >= 6 ? m.pool : m.pool.concat(lib.tracks.filter((t) => !m.pool.includes(t)))
  const songs = pick(pool)
  const title = nameOf(text)
  const why = m.why.length ? ` ${m.why.join(', ')}` : ''
  const thin = m.pool.length < 6 ? ` Only ${m.pool.length} matched, so I filled it out with others.` : ''
  const artist = songs[0]?.artist
  return {
    from: 'bot',
    text: `I picked ${songs.length} songs${why} from your library and left out anything you’ve skipped lately.${thin} It’s a surprise: press play and see.`,
    card: cardOf(title, songs),
    follow: ['Another one like it', ...(artist ? [`More ${artist}`] : []), 'Songs I added but never played'],
  }
}

/** Steering the DJ: what it does, in its own words. */
export function steerDj(text: string): string {
  const run = djStore.get().run
  if (!run) return 'The DJ isn’t on. Start it first.'
  const q = fold(text)
  const lib = djLibrary()
  const c = libraryStore.get().data
  const p = playerStore.get()
  const cur = p.index >= 0 && c ? c.tracks[p.queue[p.index]] : undefined
  if (has(q, 'surprise')) {
    djStore.skip()
    return 'Something you’d never guess is coming up next.'
  }
  if (has(q, 'keep it like this', 'keep going', 'this is good')) return 'Staying on this course.'
  if (has(q, 'less ', 'no more ', 'not ') && lib) {
    const name = q.replace(/^(less|no more|not)\s+/, '').trim()
    const ids = lib.tracks.filter((t) => fold(t.artist).trim() === name || (cur && name === fold(cur.artist).trim() && t.artistId === cur.artistId)).map((t) => t.id)
    if (ids.length) {
      djStore.avoid(ids)
      return `Fewer songs by ${lib.byId.get(ids[0])?.artist ?? name} for the rest of this run.`
    }
  }
  if (has(q, 'calm', 'slow', 'quiet', 'softer') && lib) {
    const fast = lib.tracks.filter((t) => t.bpm && t.bpm > 118).map((t) => t.id)
    if (fast.length) {
      djStore.avoid(fast)
      return 'Got it. Calmer from the next set.'
    }
    return 'I don’t know the tempo of most of your songs, so I can’t tell calm from lively yet.'
  }
  if (has(q, 'energy', 'upbeat', 'faster', 'louder') && lib) {
    const slow = lib.tracks.filter((t) => t.bpm && t.bpm < 100).map((t) => t.id)
    if (slow.length) {
      djStore.avoid(slow)
      return 'Turning it up a little from the next set.'
    }
    return 'I don’t know the tempo of most of your songs, so I can’t tell calm from lively yet.'
  }
  if (has(q, 'skip', 'next')) {
    djStore.skip()
    return 'Moving on.'
  }
  return 'I can make it calmer or livelier, play less of an artist, or surprise you. Try one of the chips.'
}
