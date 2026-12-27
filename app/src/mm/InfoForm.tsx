/**
 * Edit song info / Edit album info, from the ⋯ and right-click menus. Saves to the catalogue only
 * (lib/metaEdit.ts): the files on Drive keep their tags.
 *
 * Artists: in order, the first is the main one (press another to make it the main one, × removes). The field
 * suggests library artists; a name that isn't in the library can be added too: on a song it stays a credit,
 * on an album it becomes a library artist.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { actions } from '../actions/actions'
import { saveAlbumInfo, saveTrackInfo } from '../actions/saveInfo'
import { useToast } from '../components/ui'
import { albumCredits, cleanCredits, creditsText, foldName, trackCredits, type Credit } from '../lib/metaEdit'
import { songArtists } from '../lib/songArtists'
import { albumGenresOf, useGenres } from '../state/genres'
import { useLibrary, type Catalogue } from '../state/library'
import { useSession } from '../state/session'
import { libraryFacets } from '../state/smart'
import { artistInfos, plural } from '../state/views'
import { Combo, Picked, type ComboItem } from './Combo'
import { Field } from './Field'
import { FieldHint, FormCover, FormShell } from './Form'
import { Chip, Picture, SwitchRow, Sym } from './kit'
import { artPic } from './pics'

const OFFLINE = 'Needs a connection to save'
const useOnline = () => useSession().status === 'signed-in' && navigator.onLine

const sameCredits = (a: Credit[], b: Credit[]) => JSON.stringify(a.map((x) => x.id ?? `?${foldName(x.name)}`)) === JSON.stringify(b.map((x) => x.id ?? `?${foldName(x.name)}`))

/** "3" → 3, "" → null, junk → undefined (invalid). */
function parseNum(s: string, min: number, max: number): number | null | undefined {
  const t = s.trim()
  if (!t) return null
  if (!/^\d+$/.test(t)) return undefined
  const n = Number(t)
  return n >= min && n <= max ? n : undefined
}

/* ── Artists ───────────────────────────────────────── */

function ArtistsField({ c, value, onChange, mode, label, extra }: { c: Catalogue; value: Credit[]; onChange: (v: Credit[]) => void; mode: 'song' | 'album'; label: string; extra?: ReactNode }) {
  const [q, setQ] = useState('')
  const pool = useMemo(() => {
    const infos = artistInfos(c)
    return Object.values(c.artists)
      .map((a) => {
        const i = infos.get(a.id)
        const songs = i?.tracks ?? 0
        const albums = i?.albums.length ?? 0
        return { a, key: foldName(a.name), songs, albums, sub: [albums ? plural(albums, 'album', 'albums') : null, songs ? plural(songs, 'song', 'songs') : null].filter(Boolean).join(', ') || 'In your library' }
      })
      // a combined "A, B" artist (from a collab album's tag) isn't offered: its pieces are
      .filter((x) => x.albums > 0 || !splitCombined(c, { name: x.a.name, id: x.a.id }))
      .sort((x, y) => y.songs - x.songs || x.a.name.localeCompare(y.a.name))
  }, [c])
  const items = useMemo<(ComboItem & { credit: Credit })[]>(() => {
    const ids = new Set(value.map((x) => x.id).filter(Boolean))
    const names = new Set(value.map((x) => foldName(x.name)))
    const f = foldName(q)
    const rank = (k: string) => (k.startsWith(f) ? 0 : k.split(' ').some((w) => w.startsWith(f)) ? 1 : k.includes(f) ? 2 : 3)
    const shown = pool.filter((x) => !ids.has(x.a.id) && !names.has(x.key) && (!f || rank(x.key) < 3))
    if (f) shown.sort((x, y) => rank(x.key) - rank(y.key))
    const out = shown.slice(0, 60).map((x) => ({ key: x.a.id, name: x.a.name, sub: x.sub, pic: x.a.image ? artPic(c, x.a) : null, credit: { name: x.a.name, id: x.a.id } as Credit }))
    const typed = q.trim()
    if (typed && !pool.some((x) => x.key === f) && !names.has(f)) out.push({ key: `new:${typed}`, name: typed, sub: mode === 'album' ? 'New artist in your library' : 'Not in your library', pic: null, credit: { name: typed } })
    return out
  }, [pool, value, q, c, mode])
  return (
    <div>
      <Combo label={label} browse bad={!value.length} value={q} onChange={setQ} items={items} onPick={(it) => (setQ(''), onChange(cleanCredits([...value, it.credit])))} onBack={() => value.length > 1 && onChange(value.slice(0, -1))} />
      <Picked
        items={value.map((a, i) => {
          const lib = a.id ? c.artists[a.id] : undefined
          return { key: a.id ?? `?${a.name}`, name: a.name, pic: lib?.image ? artPic(c, lib) : null, note: !i && value.length > 1 ? 'Main' : lib ? undefined : mode === 'album' ? 'New' : 'Not in library' }
        })}
        onPress={(i) => onChange([value[i], ...value.filter((_, k) => k !== i)])}
        pressTitle="Make main artist"
        onRemove={(i) => onChange(value.filter((_, k) => k !== i))}
      />
      {extra}
      <FieldHint>{value.length > 1 ? `Shown as ${creditsText(value)}. Press an artist to make it the main one.` : value.length ? `Add more for ${mode === 'album' ? 'an album' : 'a song'} by several artists.` : 'Pick at least one artist.'}</FieldHint>
    </div>
  )
}

/** The library artists a combined artist name stands for (at least one piece is a library artist), or null. */
function splitCombined(c: Catalogue, a: Credit): Credit[] | null {
  const pieces = songArtists({ artist: a.name, artistId: '' }, c).filter((x) => x.id !== a.id)
  if (pieces.length < 2 || !pieces.some((x) => x.id)) return null
  return pieces.map((x) => (x.id ? { name: x.name, id: x.id } : { name: x.name }))
}

/* ── Song ──────────────────────────────────────────── */

export function EditSong({ trackId }: { trackId: string }) {
  const toast = useToast()
  const { data } = useLibrary()
  const online = useOnline()
  const t = data?.tracks[trackId]
  const [initial] = useState(() => (t && data ? trackCredits(t, data) : []))
  const [title, setTitle] = useState(t?.title ?? '')
  const [artists, setArtists] = useState<Credit[]>(initial)
  const [num, setNum] = useState(t?.track != null ? String(t.track) : '')
  const [disc, setDisc] = useState(String(t?.disc || 1))
  if (!data || !t) return null
  const album = data.albums[t.albumId]

  const n = parseNum(num, 0, 999)
  const d = parseNum(disc, 1, 99)
  const valid = !!title.trim() && artists.length > 0 && n !== undefined && d !== undefined && d !== null
  const save = () => {
    if (!valid) return
    actions.closeDialog()
    void saveTrackInfo(toast, t.id, {
      title: title.trim(),
      artists: sameCredits(artists, initial) ? undefined : artists,
      track: n === (t.track ?? null) ? undefined : n,
      disc: d ?? undefined,
    })
  }
  return (
    <FormShell title="Edit song info" width={760} submit="Save" onSubmit={save} onClose={() => actions.closeDialog()} off={online ? null : OFFLINE}>
      <FormCover cover={<Cover fileId={album?.cover} note={album?.title} />}>
        <div style={{ display: 'grid', gap: 20 }}>
          <Field label="Title" data-first bad={!title.trim()} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
          <ArtistsField c={data} value={artists} onChange={setArtists} mode="song" label="Artists" />
          <div style={{ display: 'flex', gap: 12 }}>
            <Field label="Track" flex={1} inputMode="numeric" maxLength={3} bad={n === undefined} value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} />
            <Field label="Disc" flex={1} inputMode="numeric" maxLength={2} bad={d === undefined || d === null} value={disc} onChange={(e) => setDisc(e.target.value.replace(/\D/g, ''))} />
          </div>
          <Note>The file on Drive keeps its own tags, and a later import won’t undo this.</Note>
        </div>
      </FormCover>
    </FormShell>
  )
}

const Cover = ({ fileId, note }: { fileId: string | null | undefined; note?: string }) => (
  <>
    <Picture pic={{ fileId, icon: 'album' }} r="24px" />
    <span className="mm-1" style={{ marginTop: 10, textAlign: 'center', color: 'var(--q)', fontSize: 15 }}>
      {note}
    </span>
  </>
)
const Note = ({ children }: { children: ReactNode }) => <p style={{ margin: '0 4px 0 20px', color: 'var(--q)', fontSize: 15, lineHeight: 1.45 }}>Changes your library on every device. {children}</p>

/* ── Album ─────────────────────────────────────────── */

export function EditAlbum({ albumId }: { albumId: string }) {
  const toast = useToast()
  const { data } = useLibrary()
  const { doc } = useGenres()
  const online = useOnline()
  const a = data?.albums[albumId]
  const [initial] = useState(() => (a && data ? albumCredits(a, data) : []))
  const [initialGenres] = useState(() => albumGenresOf(doc, a).genres)
  const [title, setTitle] = useState(a?.title ?? '')
  const [artists, setArtists] = useState<Credit[]>(initial)
  const [year, setYear] = useState(a?.year ? String(a.year) : '')
  const [genres, setGenres] = useState<string[]>(initialGenres)
  const [typed, setTyped] = useState('')
  const [retag, setRetag] = useState(true)
  const facets = useMemo(() => (data ? libraryFacets(data, doc) : null), [data, doc])
  if (!data || !a) return null

  // one combined artist ("Night Tide, Kiri no Oto", from a collab album's tag) whose pieces are library artists: offer the split
  const split = artists.length === 1 && artists[0].id ? splitCombined(data, artists[0]) : null

  const y = parseNum(year, 1000, 2999)
  const artistsChanged = !sameCredits(artists, initial)
  // songs that follow the album artist (credited exactly as the album is now)
  const following = artistsChanged
    ? Object.values(data.tracks).filter((t) => t.albumId === a.id && (foldName(t.artist) === foldName(a.artist) || sameCredits(trackCredits(t, data), initial))).length
    : 0
  const genresChanged = JSON.stringify(genres) !== JSON.stringify(initialGenres)
  const valid = !!title.trim() && artists.length > 0 && y !== undefined
  const save = () => {
    if (!valid) return
    actions.closeDialog()
    void saveAlbumInfo(toast, a.id, {
      title: title.trim() !== a.title ? title.trim() : undefined,
      artists: artistsChanged ? artists : undefined,
      year: (y ?? null) !== (a.year ?? null) ? y : undefined,
      retagSongs: retag,
      genres: genresChanged ? genres : undefined,
    })
  }
  const addGenre = (g: string) => {
    const v = g.trim()
    if (v && !genres.some((x) => x.toLowerCase() === v.toLowerCase())) setGenres([...genres, v])
    setTyped('')
  }
  const f = typed.trim().toLowerCase()
  const known = (facets?.genres ?? []).filter((g) => !genres.includes(g) && g.toLowerCase().includes(f))
  const genreItems: ComboItem[] = known.slice(0, 80).map((g) => ({ key: g, name: g, end: <span style={{ color: 'var(--q)', fontSize: 15 }}>{plural(facets?.genreSongs?.[g] ?? 0, 'song', 'songs')}</span> }))
  if (f && ![...known, ...genres].some((g) => g.toLowerCase() === f)) genreItems.push({ key: `new:${f}`, name: typed.trim(), sub: 'New genre' })
  return (
    <FormShell title="Edit album info" width={760} submit="Save" onSubmit={save} onClose={() => actions.closeDialog()} off={online ? null : OFFLINE}>
      <FormCover cover={<Cover fileId={a.cover} note={plural(a.trackCount ?? Object.values(data.tracks).filter((t) => t.albumId === a.id).length, 'song', 'songs')} />}>
        <div style={{ display: 'grid', gap: 20 }}>
          <Field label="Title" data-first bad={!title.trim()} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
          <ArtistsField
            c={data}
            value={artists}
            onChange={setArtists}
            mode="album"
            label="Album artists"
            extra={
              split && (
                <Chip onClick={() => setArtists(split)} style={{ marginTop: 12, minHeight: 44, borderRadius: 22, padding: '0 18px 0 14px' }}>
                  <Sym name="call_split" size={22} />
                  Split into {split.map((x) => x.name).join(' + ')}
                </Chip>
              )
            }
          />
          {following > 0 && (
            <SwitchRow small on={retag} onClick={() => setRetag(!retag)}>
              Also credit {plural(following, 'song', 'songs')} by {a.artist} to {creditsText(artists) || '…'}
            </SwitchRow>
          )}
          <Field label="Year" inputMode="numeric" maxLength={4} bad={y === undefined} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} box={{ width: 160 }} />
          <div>
            <Combo label="Genres" browse value={typed} onChange={setTyped} items={genreItems} onPick={(it) => addGenre(it.name)} onBack={() => setGenres(genres.slice(0, -1))} onBlur={() => typed.trim() && addGenre(typed)} />
            <Picked items={genres.map((g) => ({ key: g, name: g }))} onRemove={(i) => setGenres(genres.filter((_, k) => k !== i))} />
            <FieldHint>{genres.length ? 'Saved for this album on every device.' : 'None set, so the app picks them.'}</FieldHint>
          </div>
          <Note>The files on Drive keep their own tags, and a later import won’t undo this.</Note>
        </div>
      </FormCover>
    </FormShell>
  )
}
