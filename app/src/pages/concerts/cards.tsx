/**
 * Concert cards (DS CxPoster / CxCard), both with the Glow treatment: the artist photo blurred behind
 * the card. The poster is one of the next three shows you can buy for; the card is a row of the month
 * list. Tapping the card or the name opens the Artist page (a show headlined by someone outside the
 * library opens its form instead); Tickets opens Ticketmaster (or the saved link); the "Added by you"
 * pill reopens the form.
 */
import { Fragment, useMemo, type MouseEvent } from 'react'
import { Art, Glow, artistArt } from '../../components/ui'
import { Icon } from '../../design/icons'
import { useLibrary, type Catalogue } from '../../state/library'
import { buildShows, dateLine, kmLabel, metaLine, nearbyShows, statusLook, type Show } from '../../state/concertViews'
import { useConcerts, type ShowArtist } from '../../state/concerts'
import { useReleases } from '../../state/releases'
import { artistHref } from '../../shell/routes'
import { DateBlock, StatusChip, Tickets, openArtist } from './parts'

/** The artist photo, else the cover of one of their albums (their Deezer photo when not in the library): the card art and its glow. */
function lookOf(c: Catalogue, act: ShowArtist, wide?: boolean): { fileId?: string | null; v?: number; src?: string } {
  if (!act.id) return { src: act.img }
  const a = c.artists[act.id]
  const img = (wide && a?.background) || a?.image
  if (img) return { fileId: img.id, v: img.v }
  const al = Object.values(c.albums).find((x) => x.artistId === act.id && x.cover)
  return { fileId: al?.cover }
}

const names = (acts: ShowArtist[]) => acts.map((a) => a.name).join(', ')

/** The artist's name: a link to their page, plain text when they aren't in the library. */
function ActName({ act, className }: { act: ShowArtist; className?: string }) {
  if (!act.id) return <span className={className}>{act.name}</span>
  return (
    <a href={artistHref(act.id)} className={className} onClick={openArtist(act.id)}>
      {act.name}
    </a>
  )
}

/* ── Poster ─────────────────────────────────────────── */

export function PosterCard({ c, show, phone }: { c: Catalogue; show: Show; phone: boolean }) {
  const [main, ...others] = show.acts
  // the artist background when there is one (wider), else the photo, else an album cover
  const img = lookOf(c, main, true)
  const glow = lookOf(c, main)
  const sl = statusLook(show)
  return (
    <article className="sn-cx-poster has-glow" onClick={main.id ? openArtist(main.id) : undefined}>
      <Glow {...glow} />
      <div className="sn-cx-poster-art">
        <Art {...img} placeholder="person" />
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
        <ActName act={main} className="sn-cx-name" />
        <span className="sn-cx-place">
          {show.venue} · {show.city}
        </span>
        {show.festival && others.length > 0 && (
          <span className="sn-cx-lineup">
            <span className="faces">
              {others.slice(0, 4).map((a) => (
                <Art key={a.id ?? a.name} {...artistArt(c.artists[a.id ?? ''])} />
              ))}
            </span>
            + {names(others)}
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
  const [main, ...others] = show.acts
  const sl = statusLook(show)
  const look = lookOf(c, main)
  const place = [show.venue, show.city, kmLabel(show.km)].filter(Boolean).join(' · ')
  const chipClick = show.manual ? (e: MouseEvent) => (e.stopPropagation(), onEdit(show)) : undefined
  return (
    <article className={`sn-cx-card has-glow ${show.status === 'cancelled' ? 'is-cancelled' : ''}`} onClick={main.id ? openArtist(main.id) : chipClick}>
      <Glow {...look} />
      <DateBlock show={show} />
      <Art {...look} round placeholder="person" />
      <div className="sn-cx-card-text">
        <span className="sn-cx-dl">{dateLine(show)}</span>
        <span className="sn-cx-card-name">
          <ActName act={main} />
          {show.isNew && <span className="sn-cx-new">New</span>}
        </span>
        {show.manual && others.length > 0 && (
          <span className="sn-cx-with">
            with{' '}
            {others.map((a, i) => (
              <Fragment key={a.id ?? a.name}>
                {i > 0 && ', '}
                <ActName act={a} />
              </Fragment>
            ))}
          </span>
        )}
        <span className="sn-cx-place">{place}</span>
        {show.festival && !phone && (
          <span className="sn-cx-fest sn-cx-fest--card">
            <Icon name="festival" />
            {[show.festival, names(others)].filter(Boolean).join(' · ')}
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
