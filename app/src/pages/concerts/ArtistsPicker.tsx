/**
 * Who plays (Add a show): the chosen artists in bill order, and a search under them to add more. It lists
 * library artists first, then artists on Deezer (with their photo), and always offers the typed name as it
 * is, so it works offline and for artists Deezer doesn't have.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Art, IconButton, artistArt } from '../../components/ui'
import { Icon } from '../../design/icons'
import { inLibrary, searchDzArtists, type DzArtistHit } from '../../lib/deezer'
import { sameArtist } from '../../state/concertDoc'
import type { ShowArtist } from '../../state/concerts'
import { artistMatches } from '../../state/concertViews'
import type { Catalogue } from '../../state/library'
import { plural } from '../../state/views'

type Hit = { kind: 'lib' | 'dz' | 'typed'; artist: ShowArtist; note?: string }

const artOf = (c: Catalogue, a: ShowArtist) => (a.id ? artistArt(c.artists[a.id]) : { src: a.img, round: true, placeholder: 'person' as const })

export function ArtistsPicker({ c, value, onChange, autoFocus }: { c: Catalogue; value: ShowArtist[]; onChange: (v: ShowArtist[]) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  /** Deezer's answer and the text it is for */
  const [dz, setDz] = useState<{ q: string; hits: DzArtistHit[] }>({ q: '', hits: [] })
  const input = useRef<HTMLInputElement>(null)
  const typed = q.trim().replace(/\s+/g, ' ')

  useEffect(() => {
    if (!autoFocus) return
    const t = window.setTimeout(() => input.current?.focus({ preventScroll: true }), 60)
    return () => window.clearTimeout(t)
  }, [autoFocus])

  useEffect(() => {
    if (typed.length < 2) return
    const ctl = new AbortController()
    const t = window.setTimeout(() => {
      searchDzArtists(typed, ctl.signal)
        .then((hits) => setDz({ q: typed, hits }))
        // offline or no proxy: the typed name can still be added
        .catch(() => !ctl.signal.aborted && setDz({ q: typed, hits: [] }))
    }, 300)
    return () => {
      ctl.abort()
      window.clearTimeout(t)
    }
  }, [typed])

  const hits = useMemo<Hit[]>(() => {
    if (!typed) return []
    const free = (h: Hit) => !value.some((v) => sameArtist(v, h.artist))
    const lib = artistMatches(c, typed, 4 + value.length)
      .map((a): Hit => ({ kind: 'lib', artist: { id: a.id, name: a.name }, note: plural(a.releases, 'release', 'releases') }))
      .filter(free)
      .slice(0, 4)
    const out = (dz.q === typed ? dz.hits : [])
      .filter((a) => !inLibrary(c, a))
      .map((a): Hit => ({ kind: 'dz', artist: { name: a.name, dz: a.id, img: a.picture ?? undefined } }))
      .filter(free)
      .slice(0, 4)
    const own: Hit = { kind: 'typed', artist: { name: typed } }
    const listed = [...lib, ...out]
    return free(own) && !listed.some((h) => sameArtist(h.artist, own.artist)) ? [...listed, own] : listed
  }, [c, typed, dz, value])
  const at = Math.min(sel, Math.max(0, hits.length - 1))
  const open = typed.length > 0

  const add = (a: ShowArtist) => {
    onChange([...value, a])
    setQ('')
    setSel(0)
    input.current?.focus({ preventScroll: true })
  }
  const remove = (i: number) => {
    onChange(value.filter((_, k) => k !== i))
    input.current?.focus({ preventScroll: true })
  }
  const moveUp = (i: number) => {
    const next = [...value]
    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
    onChange(next)
  }

  return (
    <div className="sn-cx-pick">
      {/* Edit: the dialog's first focus lands on the list, not in the search (it would open the phone's keyboard) */}
      {value.length > 0 && (
        <ul className="sn-cx-picks" tabIndex={-1} data-autofocus={autoFocus ? undefined : ''}>
          {value.map((a, i) => (
            <li key={a.id ?? a.dz ?? a.name} className="sn-cx-picked">
              <Art {...artOf(c, a)} />
              <div>
                <b>{a.name}</b>
                <span>{[value.length > 1 && i === 0 && 'Headliner', a.id ? 'In your library' : 'Not in your library'].filter(Boolean).join(' · ')}</span>
              </div>
              {i > 0 && <IconButton icon="arrow_upward" label={`Move ${a.name} up`} size="sm" onClick={() => moveUp(i)} />}
              <IconButton icon="close" label={`Remove ${a.name}`} size="sm" onClick={() => remove(i)} />
            </li>
          ))}
        </ul>
      )}
      <span className="sn-cx-city">
        <Icon name={value.length ? 'add' : 'search'} />
        <input
          ref={input}
          value={q}
          placeholder={value.length ? 'Add another artist' : 'Any artist'}
          onChange={(e) => {
            setQ(e.target.value)
            setSel(0)
          }}
          onKeyDown={(e) => {
            if (!open) return
            if (e.key === 'Escape') {
              // closes the matches, not the dialog (overlay.tsx leaves an open combobox alone)
              e.preventDefault()
              e.stopPropagation()
              setQ('')
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel(Math.min(hits.length - 1, at + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel(Math.max(0, at - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (hits[at]) add(hits[at].artist)
            }
          }}
          role="combobox"
          aria-expanded={open}
          aria-controls="cx-artist-hits"
          aria-label={value.length ? 'Add another artist' : 'Artist'}
          spellCheck={false}
          autoComplete="off"
        />
      </span>
      {open && (
        <div className="sn-cx-hits" id="cx-artist-hits" role="listbox" aria-label="Artists">
          {hits.map((h, i) => (
            <Fragment key={`${h.kind}:${h.artist.id ?? h.artist.dz ?? h.artist.name}`}>
              {h.kind === 'dz' && hits[i - 1]?.kind !== 'dz' && <div className="sn-cx-hits-k">Not in your library</div>}
              <button
                type="button"
                role="option"
                aria-selected={i === at}
                className={`sn-cx-hit ${i === at ? 'is-sel' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(h.artist)}
              >
                {h.kind === 'typed' ? (
                  <span className="plus">
                    <Icon name="add" />
                  </span>
                ) : (
                  <Art {...artOf(c, h.artist)} />
                )}
                <span className="nm">{h.kind === 'typed' ? `Add “${h.artist.name}”` : h.artist.name}</span>
                {h.note && <span className="sn-t-caption sn-t-faint">{h.note}</span>}
              </button>
            </Fragment>
          ))}
          {!hits.length && <div className="sn-cx-hint">Already on the list.</div>}
        </div>
      )}
    </div>
  )
}
