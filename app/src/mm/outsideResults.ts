/** What a search finds outside the library, from Deezer: a few artists, albums and songs. They open the popup of an artist you don't have. */
import { useEffect, useMemo, useState } from 'react'
import { findOnDeezer, libraryArtistOf, type DzFound } from '../lib/deezer'
import { nameKey } from '../lib/songArtists'
import { foldTitle } from '../state/artistExtras'
import { useOnline } from '../state/downloads'
import { guest } from '../state/guest'
import type { Catalogue } from '../state/library'
import type { Pic } from './kit'

export interface OutsideRow {
  key: string
  title: string
  sub: string
  pic: Pic
  round?: boolean
  len?: string
  go: () => void
}
const KIND = { album: 'Album', ep: 'EP', single: 'Single', compile: 'Compilation' } as const
const MAX = 5

const kept = new Map<string, DzFound>()

export function useOutsideResults(q: string, c: Catalogue | null | undefined): { rows: OutsideRow[]; busy: boolean } {
  const online = useOnline()
  const key = nameKey(q)
  const ask = online && key.length > 1 ? key : ''
  const [got, setGot] = useState<{ key: string; r: DzFound | null } | null>(null)
  useEffect(() => {
    if (!ask || kept.has(ask)) return
    const stop = new AbortController()
    // once the typing rests
    const t = window.setTimeout(() => {
      findOnDeezer(q, stop.signal).then(
        (r) => {
          if (kept.size > 60) kept.clear()
          kept.set(ask, r)
          setGot({ key: ask, r })
        },
        () => !stop.signal.aborted && setGot({ key: ask, r: null }),
      )
    }, 350)
    return () => {
      window.clearTimeout(t)
      stop.abort()
    }
    // the folded words decide
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask])
  const r = ask ? (kept.get(ask) ?? null) : null
  const rows = useMemo(() => (r && c ? pick(r, key, c) : []), [r, key, c])
  return { rows, busy: !!ask && !r && got?.key !== ask }
}

function pick(r: DzFound, key: string, c: Catalogue): OutsideRow[] {
  const words = key.split(' ')
  // Deezer answers loosely: every word has to be there. Another script (ヨルシカ, Yorushika) can't be compared.
  const other = /[^\P{L}\p{Script=Latin}]/u.test(key)
  const hit = (s: string) => {
    const f = ` ${nameKey(s)}`
    return other || words.every((w) => f.includes(` ${w}`))
  }
  const titles = new Set<string>()
  const out: OutsideRow[] = []
  const add = (row: OutsideRow, once: string) => {
    if (titles.has(once)) return
    titles.add(once)
    out.push(row)
  }
  const own = (id: number, name: string) => libraryArtistOf(c, { id, name })
  for (const a of r.artists.filter((x) => hit(x.name) && !own(x.id, x.name)).slice(0, 2)) add({ key: `oa${a.id}`, title: a.name, sub: 'Artist', pic: { src: a.picture ?? undefined, icon: 'artist' }, round: true, go: () => guest.open(a) }, `a${nameKey(a.name)}`)
  const haveAlbum = (artist: string, t: string) => Object.values(c.albums).some((x) => x.artistId === artist && foldTitle(x.title) === foldTitle(t))
  let n = 0
  for (const a of r.albums) {
    const mine = own(a.ar.id, a.ar.n)
    if (n === 2 || !hit(`${a.t} ${a.ar.n}`) || (mine && haveAlbum(mine, a.t))) continue
    const had = out.length
    add({ key: `ob${a.id}`, title: a.t, sub: `${KIND[a.type] ?? 'Album'}, ${a.ar.n}`, pic: { src: a.cover ?? undefined, icon: 'album' }, go: () => guest.openAlbum({ id: a.ar.id, name: a.ar.n }, a) }, `b${foldTitle(a.t)}${a.ar.id}`)
    if (out.length > had) n++
  }
  const haveSong = (artist: string, t: string) => Object.values(c.tracks).some((x) => x.artistId === artist && foldTitle(x.title) === foldTitle(t))
  for (const t of r.tracks) {
    if (out.length >= MAX) break
    const mine = own(t.ar.id, t.ar.n)
    if (!t.p || !hit(`${t.t} ${t.ar.n}`) || (mine && haveSong(mine, t.t))) continue
    add({ key: `os${t.id}`, title: t.t, sub: `Song, ${t.ar.n}`, pic: { src: t.al.c ?? undefined, icon: 'music_note' }, len: '0:30', go: () => guest.openSong(t) }, `s${foldTitle(t.t)}${t.ar.id}`)
  }
  return out.slice(0, MAX)
}
