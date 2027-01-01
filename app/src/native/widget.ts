/**
 * Home screen widget (design_handoff_android_widget) — the app's side. The widget itself is native
 * (android/…/MaterialMusicWidget.java + WidgetRenderer / WidgetArt / WidgetState): it reads the native
 * player for what's playing and handles play / pause, previous / next, a queue row and Resume by
 * itself, also with the app closed.
 *
 * Here:
 *  - setInfo: what only the app knows — the "playing from" label, shuffle (and whether it applies),
 *    the DJ's "3/7", the library size and the picks of the "nothing playing" grid (Daily Mix 1, a
 *    radio for you, Daily Mix 2, Rediscover). Sent when it changes (at most every 1.5 s).
 *  - the liked songs around the current one and the app's theme, for the 4×2 player.
 *  - widget taps the app performs: open (full-screen player), shuffle, repeat, dj, like:<id>, day-mix,
 *    mix:<id>, radio:<id>, shuffle-all. When the tap launched the app, it waits for the catalogue first.
 */
import { isNative, MaterialMusicWidget, type WidgetInfo, type WidgetPick } from './bridge'
import { playList } from '../pages/library/playback'
import { dayMix } from '../state/daymix'
import { djDefault, djStore, djViewOf } from '../state/dj'
import { libraryStore, libraryStats, type Catalogue } from '../state/library'
import { isLiked, likedIndex } from '../state/likes'
import { findMix, mixSet, playMix, radioSet } from '../state/mixes'
import { nowPlayingStore } from '../state/nowPlaying'
import { playerStore } from '../state/player'
import { playlistsStore } from '../state/playlists'
import { radioStore } from '../state/radio'
import { settingsStore } from '../state/settings'

const DRIVE = 'https://www.googleapis.com/drive/v3/files/'
const media = (fileId: string) => `${DRIVE}${encodeURIComponent(fileId)}?alt=media`

function albumArt(c: Catalogue, albumId: string | null | undefined): string | undefined {
  const cover = albumId ? c.albums[albumId]?.cover : undefined
  return cover ? media(cover) : undefined
}

/** The grid's picks after Resume and DJ: Daily Mix 1, a radio, Daily Mix 2, Rediscover (as there are). */
function picks(c: Catalogue): WidgetPick[] {
  const out: WidgetPick[] = []
  const set = mixSet()
  if (!set) return out
  const daily = set.items.filter((m) => m.kind === 'daily')
  const redis = set.items.find((m) => m.kind === 'redis')
  const radio = radioSet(0)?.items[0]
  const mixPick = (m: (typeof set.items)[number], title: string, sub: string): WidgetPick => ({ action: `mix:${m.id}`, title, sub, art: albumArt(c, m.coverAlbums[0]) })
  if (daily[0]) out.push(mixPick(daily[0], `Daily Mix ${daily[0].n ?? 1}`, 'MADE FOR YOU'))
  if (radio) {
    const albumId = radio.albumId ?? Object.values(c.albums).find((a) => a.artistId === radio.artistId)?.id
    out.push({ action: `radio:${radio.id}`, title: radio.title, sub: 'RADIO', art: albumArt(c, albumId) })
  }
  if (daily[1]) out.push(mixPick(daily[1], `Daily Mix ${daily[1].n ?? 2}`, 'MADE FOR YOU'))
  if (redis) {
    const season = /loved in (.+)$/i.exec(redis.sub)?.[1]
    out.push(mixPick(redis, 'Rediscover', season ? `LOVED IN ${season.toUpperCase()}` : 'REDISCOVER'))
  }
  for (const m of daily.slice(2)) if (out.length < 4) out.push(mixPick(m, `Daily Mix ${m.n ?? ''}`.trim(), 'MADE FOR YOU'))
  return out
}

function buildInfo(): WidgetInfo {
  const p = playerStore.get()
  const c = libraryStore.get().data
  const kind = p.context?.kind
  const dj = djViewOf(djStore.get().run, p)
  let mixesAndRadio: WidgetPick[] = []
  try {
    mixesAndRadio = c ? picks(c) : []
  } catch {
    /* mixes not ready: the grid shows Resume and DJ */
  }
  return {
    context: p.context?.label ?? '',
    shuffleOk: kind !== 'dj' && kind !== 'radio',
    shuffle: p.shuffle,
    djStep: dj.on && dj.songIndex >= 0 && dj.songCount > 0 ? `${dj.songIndex + 1}/${dj.songCount}` : '',
    songs: c ? libraryStats(c).tracks : 0,
    picks: mixesAndRadio,
    liked: p.queue.slice(Math.max(0, p.index - 10), p.index + 30).filter(isLiked),
    theme: settingsStore.get().theme,
  }
}

/** Wait (up to `ms`) until the catalogue is loaded — a tap that launched the app arrives first. */
function whenLibrary(ms = 15_000): Promise<Catalogue | null> {
  const now = libraryStore.get().data
  if (now) return Promise.resolve(now)
  return new Promise((resolve) => {
    const stop = libraryStore.subscribe(() => {
      const c = libraryStore.get().data
      if (c) {
        stop()
        window.clearTimeout(t)
        resolve(c)
      }
    })
    const t = window.setTimeout(() => {
      stop()
      resolve(null)
    }, ms)
  })
}

async function run(action: string) {
  if (action === 'open') {
    if (playerStore.get().index >= 0) nowPlayingStore.open()
    return
  }
  if (action === 'shuffle') return playerStore.toggleShuffle()
  if (action === 'repeat') return playerStore.cycleRepeat()
  const c = await whenLibrary()
  if (!c) return
  if (action === 'dj') {
    void djStore.start(djDefault())
  } else if (action.startsWith('like:')) {
    const id = action.slice(5)
    if (!c.tracks[id]) return
    if (isLiked(id)) playlistsStore.setLiked(id, false, likedIndex().entries.get(id) ?? [])
    else if (playlistsStore.setLiked(id, true).length) djStore.noteSaved([id])
  } else if (action === 'day-mix') {
    const m = dayMix() ?? mixSet()?.items[0]
    if (m) playMix(m)
  } else if (action === 'shuffle-all') {
    playList(Object.keys(c.tracks), { kind: 'library', id: 'songs', label: 'Library · Songs' }, { shuffle: true })
  } else if (action.startsWith('mix:')) {
    const m = findMix(action.slice(4))
    if (m) playMix(m)
  } else if (action.startsWith('radio:')) {
    radioStore.startById(action.slice(6))
  }
}

export function initWidget() {
  if (!isNative) return
  let last = ''
  let timer = 0
  const flush = () => {
    window.clearTimeout(timer)
    timer = 0
    const info = buildInfo()
    const json = JSON.stringify(info)
    if (json === last) return
    last = json
    void MaterialMusicWidget.setInfo(info).catch(() => {
      last = ''
    })
  }
  // throttled: the player store changes several times a second while playing
  const changed = () => {
    if (!timer) timer = window.setTimeout(flush, 1500)
  }
  // a tap shows its result at once
  void MaterialMusicWidget.addListener('action', (e) => void run(e.action).then(flush))
  playerStore.subscribe(changed)
  playlistsStore.subscribe(changed)
  settingsStore.subscribe(changed)
  libraryStore.subscribe(changed)
  djStore.subscribe(changed)
  changed()
}
