/**
 * Concerts near you (DS ConcertsPage): the head with the location button (a popover on desktop, a sheet on
 * the phone), filter chips with counts, three posters for the next shows you can buy for, then the rest by
 * month. States: no home city (setup), first refresh (skeleton), nothing nearby (widen / change city),
 * couldn't update (amber alert over the cached list), the concerts helper not set up. Phone: an Add show FAB.
 * Ticket info comes from Ticketmaster, credited under the list (their API terms).
 * Opening the page clears the sidebar badge; shows first seen since the last visit wear "New".
 */
import { useEffect, useMemo, useState } from 'react'
import { Button, Chip, Skeleton, StickyTitle, useToast } from '../../components/ui'
import { Icon } from '../../design/icons'
import { concertsStore, useConcerts, type City, type Radius } from '../../state/concerts'
import { FILTERS, buildShows, filterFn, lastUpdated, monthGroups, nearbyShows, statusLook, updatedLabel, type Show, type ShowFilter } from '../../state/concertViews'
import { useLibrary } from '../../state/library'
import { useReleases } from '../../state/releases'
import { useIsPhone } from '../../state/viewport'
import { href, replace } from '../../shell/routes'
import { PosterCard, ShowCard } from './cards'
import { LocationPicker, PlaceForm, TicketmasterNote } from './parts'
import { plural } from '../../state/views'
import { ShowDialog, type DialogState } from './ShowDialog'

const query = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '')

export function Concerts() {
  const phone = useIsPhone()
  const toast = useToast()
  const { data } = useLibrary()
  const st = useConcerts()
  const rel = useReleases()
  const home = st.doc.home[0]
  const radius = st.doc.radius[0]
  const [filter, setFilter] = useState<ShowFilter>('all')
  const [locOpen, setLocOpen] = useState(() => query().has('loc'))
  const [dialog, setDialog] = useState<DialogState | null>(() => (query().has('add') ? { mode: 'add' } : null))
  // "new" = first seen after the previous visit; the visit itself clears the badge
  const [seenBefore, setSeenBefore] = useState<number | null>(null)
  useEffect(() => {
    if (!st.loaded || seenBefore !== null) return
    setSeenBefore(st.doc.seenAt[0])
    concertsStore.markSeen()
  }, [st.loaded, seenBefore, st.doc.seenAt])
  // first visit after setting a city (or a new day): start the refresh now rather than in the background later
  useEffect(() => {
    if (concertsStore.due() && !concertsStore.get().sweeping) void concertsStore.sweep()
  }, [])
  // ?loc / ?add came from elsewhere (Home, Settings): drop them so Back doesn't reopen
  useEffect(() => {
    if (window.location.hash.includes('?')) replace(href('concerts'))
  }, [])

  const built = useMemo(() => (data ? buildShows(data, st, st.doc, rel.doc, seenBefore ?? Number.MAX_SAFE_INTEGER) : null), [data, st, rel.doc, seenBefore])
  const near = useMemo(() => (built ? nearbyShows(built, radius) : []), [built, radius])
  const shows = useMemo(() => near.filter(filterFn(filter)), [near, filter])
  if (!data || !built) return null

  const artistsN = Object.keys(data.artists).length
  const anyData = Object.keys(st.tours).length > 0
  const firstRun = !!home && !anyData && (!!st.sweeping || (!st.error && concertsStore.due()))
  const notSetUp = st.error === 'config' && !anyData
  const failed = !!home && !!st.error && st.error !== 'config' && anyData
  const updated = lastUpdated(st)
  const posters = shows.filter((s) => statusLook(s).buy).slice(0, 3)
  const rest = shows.filter((s) => !posters.includes(s))
  const months = monthGroups(rest)
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, near.filter(filterFn(f.id)).length])) as Record<ShowFilter, number>
  const openEdit = (s: Show) => s.manual && setDialog({ mode: 'edit', show: s.manual })
  const changeRadius = (r: Radius) => {
    concertsStore.setRadius(r)
    toast.show({ icon: 'radar', text: `Radius set to ${r} km` })
  }

  const upd = st.sweeping ? `checking tour dates · ${st.sweeping.done}/${st.sweeping.total}` : updated ? `updated ${updatedLabel(updated)}` : 'not checked yet'
  const addBtn = (small?: boolean) => (
    <Button variant="outlined" size={small ? 'sm' : undefined} icon="add" onClick={() => setDialog({ mode: 'add' })}>
      Add a show
    </Button>
  )
  const header = (
    <header className="sn-cx-head">
      <div className="sn-cx-head-text">
        <span className="sn-cx-k">From the artists in your library</span>
        <h1>Concerts near you</h1>
        {home && (
          <div className="sn-cx-headrow">
            <div className="sn-cx-locwrap">
              <button type="button" className={`sn-cx-loc ${locOpen ? 'is-open' : ''}`} onClick={() => setLocOpen((v) => !v)} aria-expanded={locOpen}>
                <Icon name="location_on" />
                <b>{home.name}</b>
                <span>· {radius} km</span>
                <Icon name="expand_more" className="chev" />
              </button>
              {locOpen && <LocationPicker home={home} radius={radius} phone={phone} onClose={() => setLocOpen(false)} />}
            </div>
            <span className="sn-cx-upd">{failed ? `Updated ${updatedLabel(updated)}` : firstRun ? upd : `${plural(near.length, 'show', 'shows')} · ${upd}`}</span>
          </div>
        )}
      </div>
      {home && !phone && addBtn()}
    </header>
  )

  let body
  if (!home) body = <SetupCard artists={artistsN} />
  else if (notSetUp)
    body = (
      <section className="sn-cx-empty">
        <div className="sn-cx-setup-ic">
          <Icon name="confirmation_number" />
        </div>
        <h2>Ticketmaster isn’t connected yet</h2>
        <p>The concerts helper has no Ticketmaster key. Set the TICKETMASTER_API_KEY secret on the Firebase function and deploy it once from the PC.</p>
        <div className="sn-cx-empty-acts">
          <Button variant="primary" icon="refresh" onClick={() => concertsStore.retry()}>
            Try again
          </Button>
        </div>
      </section>
    )
  else if (firstRun) body = <ListSkeleton />
  else if (!near.length) {
    const wider = (radius === 25 ? 50 : radius === 50 ? 100 : 250) as Radius
    body = (
      <section className="sn-cx-empty">
        <div className="sn-cx-setup-ic">
          <Icon name="event_busy" />
        </div>
        <h2>No shows within {radius} km right now</h2>
        <p>
          None of your {artistsN} artists play around {home.name} in the next months. Go a little further, or check back: dates are added every day.
        </p>
        <div className="sn-cx-empty-acts">
          {radius < 250 && (
            <Button variant="primary" icon="radar" onClick={() => changeRadius(wider)}>
              Widen to {wider} km
            </Button>
          )}
          <Button
            variant="outlined"
            onClick={(e) => {
              e.stopPropagation()
              setLocOpen(true)
            }}
          >
            Change city
          </Button>
        </div>
      </section>
    )
  } else
    body = (
      <>
        <div className="sn-cx-chips" role="group" aria-label="Filter">
          {FILTERS.map((f) => (
            <Chip key={f.id} selected={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
              <span className="sn-cx-count">{counts[f.id]}</span>
            </Chip>
          ))}
        </div>
        {posters.length > 0 && (
          <div className="sn-cx-posters">
            {posters.map((s) => (
              <PosterCard key={s.key} c={data} show={s} phone={phone} />
            ))}
          </div>
        )}
        {months.map((m) => (
          <section key={m.key} className="sn-cx-month">
            <div className="sn-cx-month-head">
              <h2>{m.label}</h2>
              <span>{plural(m.items.length, 'show', 'shows')}</span>
            </div>
            <div className="sn-cx-grid2">
              {m.items.map((s) => (
                <ShowCard key={s.key} c={data} show={s} phone={phone} onEdit={openEdit} />
              ))}
            </div>
          </section>
        ))}
        {!shows.length && <div className="sn-cx-none">No shows match this filter.</div>}
        <TicketmasterNote short={phone} />
      </>
    )

  return (
    <div className={`sn-cx ${phone ? 'is-phone' : ''}`}>
      <StickyTitle title="Concerts near you" sub={home ? `${home.name} · ${radius} km` : undefined}>
        {home && !phone ? addBtn(true) : null}
      </StickyTitle>
      {header}
      {failed && (
        <div className="sn-cx-alert" role="status">
          <Icon name="cloud_off" />
          <div>
            <b>Couldn’t update concerts</b>
            <span>
              {st.error === 'offline' ? 'You’re offline. ' : 'Ticketmaster didn’t answer. '}
              These dates are from {updatedLabel(updated)}; check the status before you buy.
            </span>
          </div>
          <Button variant="outlined" size="sm" onClick={() => concertsStore.retry()}>
            Retry
          </Button>
        </div>
      )}
      {body}
      {phone && home && !firstRun && !dialog && (
        <div className="sn-cx-fabwrap">
          <button type="button" className="sn-cx-fab" onClick={() => setDialog({ mode: 'add' })}>
            <Icon name="add" />
            Add show
          </button>
        </div>
      )}
      {dialog && <ShowDialog state={dialog} phone={phone} homeCity={home?.name ?? ''} onClose={() => setDialog(null)} />}
    </div>
  )
}

/* ── First-time setup ───────────────────────────────── */

function SetupCard({ artists }: { artists: number }) {
  const toast = useToast()
  const [city, setCity] = useState<City | null>(null)
  const [radius, setRadius] = useState<Radius>(50)
  return (
    <section className="sn-cx-setup">
      <div className="sn-cx-setup-ic">
        <Icon name="location_on" />
      </div>
      <div className="sn-cx-setup-text">
        <h2>Where’s home?</h2>
        <p>Sonnar checks the tour dates of {artists > 0 ? `the ${artists} artists` : 'every artist'} in your library and shows the ones near you. Pick a city once; it’s checked every day.</p>
      </div>
      <PlaceForm city={city} onCity={setCity} radius={radius} onRadius={setRadius} />
      <div className="sn-cx-setup-foot">
        <Button
          variant="primary"
          icon="search"
          disabled={!city}
          onClick={() => {
            if (!city) return
            concertsStore.setRadius(radius)
            concertsStore.setHome(city)
            toast.show({ icon: 'confirmation_number', text: `Showing concerts near ${city.name} · ${radius} km` })
          }}
        >
          Find concerts
        </Button>
        <span className="sn-cx-hint">You can change this later in Settings.</span>
      </div>
    </section>
  )
}

/* ── Loading ────────────────────────────────────────── */

function ListSkeleton() {
  return (
    <div className="sn-cx-grid2" aria-label="Loading concerts">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} height={92} radius={18} />
      ))}
    </div>
  )
}
