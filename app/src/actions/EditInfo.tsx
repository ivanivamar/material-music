/**
 * Edit song info / Edit album info (12 Dec 2026), from the ⋯ / right-click menus. Saves to the
 * catalogue only (lib/metaEdit.ts): the files on Drive keep their tags.
 *
 *   EDIT SONG INFO                                       ×
 *   Title     [ Shore Lights                         ]
 *   Artists   (● Night Tide  MAIN ×) (◌ Mira Vell ×)
 *             [ Add an artist…                     ▾ ]
 *   Track [ 3 ]   Disc [ 1 ]
 *                                        Cancel  [Save]
 *
 * The artist picker: chips in order, the first is the main artist (tap another chip to make it the
 * main one, × removes). The field below lists library artists (photo · name · albums / songs),
 * filtered as you type; a name that isn't in the library can be added too: on a song it stays a
 * credit (the artist picker offers a Deezer search for it), on an album it becomes a library artist.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Art, Button, Checkbox, Chip, IconButton, TextField, artistArt, useToast } from '../components/ui'
import { Icon } from '../design/icons'
import { albumCredits, cleanCredits, creditsText, foldName, trackCredits, type Credit } from '../lib/metaEdit'
import { songArtists } from '../lib/songArtists'
import { albumGenresOf, useGenres } from '../state/genres'
import { useLibrary, type Catalogue } from '../state/library'
import { libraryFacets } from '../state/smart'
import { useSession } from '../state/session'
import { artistInfos, monogram, plural } from '../state/views'
import { actions } from './actions'
import { Shell } from './Dialogs'
import { saveAlbumInfo, saveTrackInfo } from './saveInfo'
import { GenreCombo } from './GenreCombo'

const sameCredits = (a: Credit[], b: Credit[]) => JSON.stringify(a.map((x) => x.id ?? `?${foldName(x.name)}`)) === JSON.stringify(b.map((x) => x.id ?? `?${foldName(x.name)}`))

/** "3" → 3, "" → null, junk → undefined (invalid). */
function parseNum(s: string, min: number, max: number): number | null | undefined {
  const t = s.trim()
  if (!t) return null
  if (!/^\d+$/.test(t)) return undefined
  const n = Number(t)
  return n >= min && n <= max ? n : undefined
}

/* ── Artist picker ─────────────────────────────────── */

type Opt = { kind: 'artist'; id: string; name: string; facts: string } | { kind: 'new'; name: string }

function ArtistCombo({ c, exclude, mode, onPick }: { c: Catalogue; exclude: Credit[]; mode: 'song' | 'album'; onPick: (a: Credit) => void }) {
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()

  const pool = useMemo(() => {
    const infos = artistInfos(c)
    return Object.values(c.artists)
      .map((a) => {
        const i = infos.get(a.id)
        const songs = i?.tracks ?? 0
        const albums = i?.albums.length ?? 0
        return { id: a.id, name: a.name, key: foldName(a.name), songs, albums, facts: (albums || songs ? [albums ? plural(albums, 'album', 'albums') : null, songs ? plural(songs, 'song', 'songs') : null].filter(Boolean).join(' · ') : 'In your library').toUpperCase() }
      })
      // a combined "A, B" artist (from a collab album's tag) isn't offered: its pieces are
      .filter((a) => a.albums > 0 || !splitCombined(c, { name: a.name, id: a.id }))
      .sort((a, b) => b.songs - a.songs || a.name.localeCompare(b.name))
  }, [c])

  const items = useMemo<Opt[]>(() => {
    const exIds = new Set(exclude.map((x) => x.id).filter(Boolean))
    const exNames = new Set(exclude.map((x) => foldName(x.name)))
    const q = foldName(value)
    let shown = pool.filter((a) => !exIds.has(a.id) && !exNames.has(a.key))
    if (q) {
      const starts = shown.filter((a) => a.key.startsWith(q))
      const word = shown.filter((a) => !a.key.startsWith(q) && a.key.split(' ').some((w) => w.startsWith(q)))
      const rest = shown.filter((a) => !a.key.startsWith(q) && !a.key.split(' ').some((w) => w.startsWith(q)) && a.key.includes(q))
      shown = [...starts, ...word, ...rest]
    }
    const out: Opt[] = shown.slice(0, 100).map((a) => ({ kind: 'artist', id: a.id, name: a.name, facts: a.facts }))
    const typed = value.trim()
    if (typed && !pool.some((a) => a.key === q) && !exNames.has(q)) out.push({ kind: 'new', name: typed })
    return out
  }, [pool, exclude, value])

  const act = Math.min(active, Math.max(0, items.length - 1))
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${act}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [act, open])

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const el = wrap.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const below = window.innerHeight - r.bottom - 12
      const above = r.top - 12
      const up = below < 200 && above > below
      const maxH = Math.max(140, Math.min(320, up ? above : below))
      setPos(up ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + 6, maxH } : { left: r.left, width: r.width, top: r.bottom + 6, maxH })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (wrap.current?.contains(t) || list.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [open])

  const pick = (o: Opt) => {
    onPick(o.kind === 'artist' ? { name: o.name, id: o.id } : { name: o.name })
    setValue('')
    setActive(0)
    input.current?.focus()
  }

  return (
    <div ref={wrap} className={`gc ae-combo ${open ? 'is-open' : ''}`}>
      <input
        ref={input}
        className="gc-input sn-input"
        value={value}
        placeholder={exclude.length ? 'Add another artist' : 'Add an artist'}
        aria-label="Add an artist"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && items[act] ? `${id}-${act}` : undefined}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setValue(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            if (!open) setOpen(true)
            else setActive(Math.min(items.length - 1, act + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive(Math.max(0, act - 1))
          } else if (e.key === 'Enter' && value.trim()) {
            // with nothing typed, Enter goes to the form (Save)
            e.preventDefault()
            if (items[act]) pick(items[act])
          } else if (e.key === 'Escape' && open) {
            e.preventDefault()
            e.stopPropagation()
            setOpen(false)
          } else if (e.key === 'Tab') setOpen(false)
        }}
      />
      <IconButton
        icon="chevD"
        label={open ? 'Close the artist list' : 'Show all artists'}
        size="sm"
        bare
        className="gc-chev"
        tabIndex={-1}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => {
          setOpen((o) => !o)
          input.current?.focus()
        }}
      />
      {open &&
        pos &&
        createPortal(
          <div
            ref={list}
            id={`${id}-list`}
            className="gc-list ae-list"
            role="listbox"
            style={{ left: pos.left, width: Math.max(pos.width, 260), top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }}
            onPointerDown={(e) => e.preventDefault()}
          >
            {items.length === 0 ? (
              <div className="gc-empty">{value.trim() ? 'Already on the list' : 'Type a name'}</div>
            ) : (
              items.map((o, i) => (
                <div
                  key={o.kind === 'artist' ? o.id : `new:${o.name}`}
                  id={`${id}-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === act}
                  className={`gc-opt ae-opt ${i === act ? 'is-active' : ''} ${o.kind === 'new' ? 'is-new' : ''}`}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(o)}
                >
                  {o.kind === 'artist' ? (
                    <>
                      <Art {...artistArt(c.artists[o.id])} size={28} />
                      <span className="ae-opt-text">
                        <span className="gc-name">{o.name}</span>
                        <span className="gc-n">{o.facts}</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="ae-av ae-av--new">
                        <Icon name="plus" />
                      </span>
                      <span className="ae-opt-text">
                        <span className="gc-name">Add “{o.name}”</span>
                        <span className="gc-n">{mode === 'album' ? 'NEW ARTIST IN YOUR LIBRARY' : 'NOT IN YOUR LIBRARY'}</span>
                      </span>
                    </>
                  )}
                </div>
              ))
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}

/** The chosen artists, in order (first = main), and the field to add more. */
function ArtistsField({ c, value, onChange, mode, label, extra }: { c: Catalogue; value: Credit[]; onChange: (v: Credit[]) => void; mode: 'song' | 'album'; label: string; extra?: React.ReactNode }) {
  const add = (a: Credit) => onChange(cleanCredits([...value, a]))
  const remove = (i: number) => onChange(value.filter((_, k) => k !== i))
  const makeMain = (i: number) => onChange([value[i], ...value.filter((_, k) => k !== i)])
  return (
    <div className="sn-tf ae-field">
      <span className="sn-tf-label">{label}</span>
      {value.length > 0 && (
        <div className="ae-chips">
          {value.map((a, i) => {
            const lib = a.id ? c.artists[a.id] : undefined
            return (
              <span key={a.id ?? `?${a.name}`} className={`ae-chip ${i === 0 ? 'is-main' : ''} ${lib ? '' : 'is-off'}`}>
                <button
                  type="button"
                  className="ae-chip-body"
                  disabled={i === 0}
                  title={i === 0 ? 'Main artist' : `Make ${a.name} the main artist`}
                  onClick={() => makeMain(i)}
                >
                  {lib ? (
                    <Art {...artistArt(lib)} size={24} />
                  ) : (
                    <span className="ae-av" aria-hidden>
                      {monogram(a.name)}
                    </span>
                  )}
                  <span className="ae-chip-name">{a.name}</span>
                  {i === 0 && value.length > 1 && <span className="ae-main">MAIN</span>}
                  {!lib && <span className="ae-new">{mode === 'album' ? 'NEW' : 'NOT IN LIBRARY'}</span>}
                </button>
                <button type="button" className="ae-chip-x" aria-label={`Remove ${a.name}`} onClick={() => remove(i)}>
                  <Icon name="x" />
                </button>
              </span>
            )
          })}
        </div>
      )}
      <ArtistCombo c={c} exclude={value} mode={mode} onPick={add} />
      {extra}
      <div className="sn-tf-sup">
        {value.length > 1 ? `Shown as ${creditsText(value)}. Tap an artist to make it the main one.` : value.length ? `Add more for ${mode === 'album' ? 'an album' : 'a song'} by several artists.` : 'Pick at least one artist.'}
      </div>
    </div>
  )
}

/** The library artists a combined artist name stands for (at least one piece is a library artist), or null. */
function splitCombined(c: Catalogue, a: Credit): Credit[] | null {
  const pieces = songArtists({ artist: a.name, artistId: '' }, c).filter((x) => x.id !== a.id)
  if (pieces.length < 2 || !pieces.some((x) => x.id)) return null
  return pieces.map((x) => (x.id ? { name: x.name, id: x.id } : { name: x.name }))
}

const useOnline = () => {
  const session = useSession()
  return session.status === 'signed-in' && navigator.onLine
}

/* ── Song ──────────────────────────────────────────── */

export function EditSongDialog({ trackId }: { trackId: string }) {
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
    <Shell label="Edit song info" onClose={() => actions.closeDialog()} wide>
      <form
        className="dlg-edit ae-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="dlg-edit-cover">
          <Art fileId={album?.cover} size={160} className="dlg-edit-img" placeholder="album" />
          <div className="dlg-hint ae-from">{album?.title}</div>
        </div>
        <div className="dlg-edit-fields">
          <TextField label="Title" value={title} onChange={setTitle} error={!title.trim()} inputProps={{ maxLength: 300, autoFocus: true }} />
          <ArtistsField c={data} value={artists} onChange={setArtists} mode="song" label="Artists" />
          <div className="ae-row">
            <TextField label="Track" value={num} onChange={(v) => setNum(v.replace(/\D/g, ''))} error={n === undefined} inputProps={{ inputMode: 'numeric', maxLength: 3, placeholder: '—' }} />
            <TextField label="Disc" value={disc} onChange={(v) => setDisc(v.replace(/\D/g, ''))} error={d === undefined || d === null} inputProps={{ inputMode: 'numeric', maxLength: 2 }} />
          </div>
          <p className="ae-note">Changes your library on every device. The file on Drive keeps its own tags, and a later import won’t undo this.</p>
        </div>
        {!online && <div className="dlg-hint">Needs a connection to save</div>}
        <div className="dlg-buttons">
          <Button variant="ghost" onClick={() => actions.closeDialog()}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" disabled={!valid || !online}>
            Save
          </Button>
        </div>
      </form>
    </Shell>
  )
}

/* ── Album ─────────────────────────────────────────── */

export function EditAlbumDialog({ albumId }: { albumId: string }) {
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
  return (
    <Shell label="Edit album info" onClose={() => actions.closeDialog()} wide>
      <form
        className="dlg-edit ae-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="dlg-edit-cover">
          <Art fileId={a.cover} size={160} className="dlg-edit-img" placeholder="album" />
          <div className="dlg-hint ae-from">{plural(a.trackCount ?? Object.values(data.tracks).filter((t) => t.albumId === a.id).length, 'song', 'songs')}</div>
        </div>
        <div className="dlg-edit-fields">
          <TextField label="Title" value={title} onChange={setTitle} error={!title.trim()} inputProps={{ maxLength: 300, autoFocus: true }} />
          <ArtistsField
            c={data}
            value={artists}
            onChange={setArtists}
            mode="album"
            label="Album artists"
            extra={
              split && (
                <button type="button" className="ae-split" onClick={() => setArtists(split)}>
                  <Icon name="call_split" />
                  <span>
                    Split into <b>{split.map((x) => x.name).join(' + ')}</b>
                  </span>
                </button>
              )
            }
          />
          {following > 0 && (
            <label className="ae-check">
              <Checkbox checked={retag} onChange={setRetag} label="Also change the songs' artists" />
              <span onClick={() => setRetag(!retag)}>
                Also credit {plural(following, 'song', 'songs')} by <b>{a.artist}</b> to <b>{creditsText(artists) || '…'}</b>
              </span>
            </label>
          )}
          <div className="ae-row">
            <TextField label="Year" value={year} onChange={(v) => setYear(v.replace(/\D/g, ''))} error={y === undefined} inputProps={{ inputMode: 'numeric', maxLength: 4, placeholder: '—' }} />
            <span />
          </div>
          <div className="sn-tf ae-field">
            <span className="sn-tf-label">Genres</span>
            {genres.length > 0 && (
              <div className="ae-chips">
                {genres.map((g) => (
                  <Chip key={g} selected check={false} title={`Remove ${g}`} trailingIcon="x" onClick={() => setGenres(genres.filter((x) => x !== g))}>
                    {g}
                  </Chip>
                ))}
              </div>
            )}
            <GenreCombo
              value={typed}
              onChange={setTyped}
              onPick={addGenre}
              genres={facets?.genres ?? []}
              counts={facets?.genreSongs}
              exclude={genres}
              allowNew
              inputClassName="sn-input"
              inputProps={{ 'aria-label': 'Add a genre', placeholder: genres.length ? 'Add another genre' : 'Add a genre', onBlur: () => typed.trim() && addGenre(typed) }}
            />
            <div className="sn-tf-sup">{genres.length ? 'Saved in the app’s genres, like Library health.' : 'None set: the app picks them (file tag, artist, MusicBrainz).'}</div>
          </div>
          <p className="ae-note">Changes your library on every device. The files on Drive keep their own tags, and a later import won’t undo this.</p>
        </div>
        {!online && <div className="dlg-hint">Needs a connection to save</div>}
        <div className="dlg-buttons">
          <Button variant="ghost" onClick={() => actions.closeDialog()}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" disabled={!valid || !online}>
            Save
          </Button>
        </div>
      </form>
    </Shell>
  )
}
