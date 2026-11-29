/**
 * Concert cards (DS CxPoster / CxCard), both with the Glow treatment: the artist photo blurred behind
 * the card. The poster is one of the next three shows you can buy for; the card is a row of the month
 * list. Tapping the card or the name opens the Artist page; Tickets opens the ticket site (or the saved
 * link); the "Added by you" pill reopens the form.
 */
import { useMemo, type MouseEvent } from 'react'
import { Art, Glow, artistArt } from '../../components/ui'
import { Icon } from '../../design/icons'
import { useLibrary, type Catalogue } from '../../state/library'
import { buildShows, dateLine, kmLabel, metaLine, nearbyShows, statusLook, type Show } from '../../state/concertViews'
import { useConcerts } from '../../state/concerts'
import { useReleases } from '../../state/releases'
import { artistHref } from '../../shell/routes'
import { DateBlock, StatusChip, Tickets, openArtist } from './parts'

/** The artist photo, else the cover of one of their albums: what the card art and its glow are made of. */
function lookOf(c: Catalogue, artistId: string, wide?: boolean): { id?: string | null; v?: number } {
  const a = c.artists[artistId]
  const img = (wide && a?.background) || a?.image
  if (img) return img
  const al = Object.values(c.albums).find((x) => x.artistId === artistId && x.cover)
  return { id: al?.cover }
}

const othersNames = (c: Catalogue, s: Show) => s.others.map((id) => c.artists[id]?.name).filter(Boolean) as string[]

/* ── Poster ─────────────────────────────────────────── */

export function PosterCard({ c, show, phone }: { c: Catalogue; show: Show; phone: boolean }) {
  const a = c.artists[show.artistId]
  // the artist background when there is one (wider), else the photo, else an album cover
  const img = lookOf(c, show.artistId, true)
  const glow = lookOf(c, show.artistId)
  const sl = statusLook(show)
  const others = othersNames(c, show)
  return (
    <article className="sn-cx-poster has-glow" onClick={openArtist(show.artistId)}>
      <Glow fileId={glow.id} v={glow.v} />
      <div className="sn-cx-poster-art">
        <Art fileId={img.id} v={img.v} placeholder="person" />
        <DateBlock show={show} className="sn-cx-poster-date" />
        <span className="sn-cx-poster-chip">
          <StatusChip show={show} solid />
        </span>
      </div>
      <div className="sn-cx-poster-body">
        {show.festival && (
          <span className="sn-cx-fest">
            <Icon name="festival" />
            {show.festival}
          </span>
        )}
        <a href={artistHref(show.artistId)} className="sn-cx-name" onClick={openArtist(show.artistId)}>
          {a?.name}
        </a>
        <span className="sn-cx-place">
          {show.venue} · {show.city}
        </span>
        {show.festival && others.length > 0 && (
          <span className="sn-cx-lineup">
            <span className="faces">
              {show.others.slice(0, 4).map((id) => (
                <Art key={id} {...artistArt(c.artists[id])} />
              ))}
            </span>
            + {others.join(', ')}
          </span>
        )}
        {sl.note && <span className="sn-cx-note">{sl.note}</span>}
        <div className="sn-cx-poster-foot">
          <span className="sn-cx-meta">{metaLine(show, !phone)}</span>
          <Tickets show={show} pill small={phone} />
        </div>
      </div>
    </article>
  )
}

/* ── Month card ─────────────────────────────────────── */

export function ShowCard({ c, show, phone, onEdit }: { c: Catalogue; show: Show; phone: boolean; onEdit: (s: Show) => void }) {
  const a = c.artists[show.artistId]
  const sl = statusLook(show)
  const look = lookOf(c, show.artistId)
  const others = othersNames(c, show)
  const place = [show.venue, show.city, kmLabel(show.km)].filter(Boolean).join(' · ')
  const chipClick = show.manual ? (e: MouseEvent) => (e.stopPropagation(), onEdit(show)) : undefined
  return (
    <article className={`sn-cx-card has-glow ${show.status === 'cancelled' ? 'is-cancelled' : ''}`} onClick={openArtist(show.artistId)}>
      <Glow fileId={look.id} v={look.v} />
      <DateBlock show={show} />
      <Art fileId={look.id} v={look.v} round placeholder="person" />
      <div className="sn-cx-card-text">
        <span className="sn-cx-dl">{dateLine(show)}</span>
        <span className="sn-cx-card-name">
          <a href={artistHref(show.artistId)} onClick={openArtist(show.artistId)}>
            {a?.name}
          </a>
          {show.isNew && <span className="sn-cx-new">New</span>}
        </span>
        <span className="sn-cx-place">{place}</span>
        {show.festival && !phone && (
          <span className="sn-cx-fest sn-cx-fest--card">
            <Icon name="festival" />
            {[show.festival, others.join(', ')].filter(Boolean).join(' · ')}
          </span>
        )}
        <span className="sn-cx-card-status">
          <StatusChip show={show} onClick={chipClick} />
          {show.price && !phone && <span className="sn-cx-price">{show.price}</span>}
          {sl.note && <span className="sn-cx-note">{sl.note}</span>}
        </span>
      </div>
      <Tickets show={show} />
    </article>
  )
}

/* ── Home shelf data ────────────────────────────────── */

/** Up to four nearby shows you can buy (or soon) for the Home shelf, and the total for "See all". */
export function useConcertShelf(): { shows: Show[]; total: number; city: string; radius: number } | null {
  const { data } = useLibrary()
  const st = useConcerts()
  const rel = useReleases()
  return useMemo(() => {
    const home = st.doc.home[0]
    if (!data || !home) return null
    const near = nearbyShows(buildShows(data, st, st.doc, rel.doc, st.doc.seenAt[0]), st.doc.radius[0])
    const shows = near.filter((s) => statusLook(s).buy || s.status === 'notyet').slice(0, 4)
    return shows.length ? { shows, total: near.length, city: home.name, radius: st.doc.radius[0] } : null
  }, [data, st, rel.doc])
}
