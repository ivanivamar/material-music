/** Concerts: shows by your artists near home, from Ticketmaster and added by hand. */
import { Fragment, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useToast } from '../components/ui'
import { openExternal } from '../pages/releases/parts'
import { artistHref, go, href, replace } from '../shell/routes'
import { concertsStore, useConcerts, type ManualShow } from '../state/concerts'
import { FILTERS, buildShows, filterFn, kmLabel, lastUpdated, monthGroups, nearbyShows, type Show, type ShowFilter } from '../state/concertViews'
import type { ShowArtist } from '../state/concertDoc'
import { guest } from '../state/guest'
import { useLibrary, type Catalogue } from '../state/library'
import { useReleases } from '../state/releases'
import { useIsPhone } from '../state/viewport'
import { Carousel } from './Carousel'
import { Chip, Pb, Picture, Sym, Thumb, sx, Ib } from './kit'
import { ActsPopup } from './ActsPopup'
import { atText } from './rows'
import { ShowForm, actPic, whoText } from './ShowForm'
import { Where } from './Where'

const H2 = sx('margin: 0 0 16px; font-size: 28px; line-height: 1.2; font-weight: 450')
const query = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '')
const noon = (iso: string) => new Date(`${iso}T12:00:00`)
const say = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', o)
const dayMonth = (d: Date) => say(d, { day: 'numeric', month: 'long' })

/** What a show's line says, its icon and colour. */
function status(s: Show): [string, string, string] {
  switch (s.status) {
    case 'onsale':
      return ['On sale', 'confirmation_number', 'var(--ok)']
    case 'presale':
      return ['Presale', 'lock_clock', 'var(--blue)']
    case 'notyet':
      return [s.ev?.saleStart ? `On sale ${dayMonth(new Date(s.ev.saleStart))}` : 'Not on sale yet', 'event', 'var(--q)']
    case 'soldout':
      return ['Sold out', 'block', 'var(--q)']
    case 'resched':
      return [s.ev?.movedFrom ? `Moved from ${dayMonth(noon(s.ev.movedFrom))}` : 'Moved', 'event_repeat', 'var(--warn)']
    case 'postponed':
      return ['Postponed', 'hourglass_top', 'var(--warn)']
    case 'cancelled':
      return ['Cancelled', 'cancel', 'var(--err)']
    default:
      return ['Added by you', 'person', 'var(--q)']
  }
}
const canBuy = (s: Show) => !!s.url && ['onsale', 'presale', 'resched', 'mine'].includes(s.status)
const placeOf = (s: Show) => [s.venue, s.city].filter(Boolean).join(', ')
const timeOf = (s: Show) => (s.status === 'postponed' ? 'No new date yet' : (s.time ?? ''))
const twoDays = (s: Show) => !!s.end && s.end !== s.date
const fullDay = (s: Show) => {
  const o = { weekday: 'long', day: 'numeric', month: 'long' } as const
  return twoDays(s) ? `${say(noon(s.date), { day: 'numeric', month: 'long' })} to ${say(noon(s.end!), { day: 'numeric', month: 'long' })}` : say(noon(s.date), o)
}

export function Concerts() {
  const { data } = useLibrary()
  return data ? <Page c={data} /> : null
}

function Page({ c }: { c: Catalogue }) {
  const phone = useIsPhone()
  const st = useConcerts()
  const rel = useReleases()
  const home = st.doc.home[0]
  const radius = st.doc.radius[0]
  const [filter, setFilter] = useState<ShowFilter>('all')
  const [bill, setBill] = useState<Show | null>(null)
  const [where, setWhere] = useState(() => query().has('loc'))
  const [form, setForm] = useState<{ show?: ManualShow } | null>(() => (query().has('add') ? {} : null))
  // "New": first seen after the last visit. This visit clears the badge
  const [seen, setSeen] = useState<number | null>(null)
  useEffect(() => {
    if (!st.loaded || seen !== null) return
    setSeen(st.doc.seenAt[0])
    concertsStore.markSeen()
  }, [st.loaded, seen, st.doc.seenAt])
  useEffect(() => {
    if (concertsStore.due() && !concertsStore.get().sweeping) void concertsStore.sweep()
    if (window.location.hash.includes('?')) replace(href('concerts'))
  }, [])

  const built = useMemo(() => buildShows(c, st, st.doc, rel.doc, seen ?? Number.MAX_SAFE_INTEGER), [c, st, rel.doc, seen])
  const near = useMemo(() => nearbyShows(built, radius), [built, radius])
  const shows = near.filter(filterFn(filter))

  const any = Object.keys(st.tours).length > 0
  const artists = Object.keys(c.artists).length.toLocaleString('en-US')
  const at = lastUpdated(st)
  const mine = near.length > 0
  const state = !home ? 'city' : st.error === 'config' && !any && !mine ? 'conn' : !any && !mine && (st.sweeping || (!st.error && concertsStore.due())) ? 'first' : 'ok'
  const ok = state === 'ok'
  const failed = ok && !!st.error && any
  const line =
    state === 'city'
      ? 'Shows by your artists, near home'
      : state === 'conn'
        ? 'Not connected'
        : state === 'first'
          ? `Looking for shows by your ${artists} artists near ${home!.name}…`
          : `${near.length || 'No'} ${near.length === 1 ? 'show' : 'shows'} near ${home!.name}${st.sweeping ? `, checking ${st.sweeping.done.toLocaleString('en-US')} of ${st.sweeping.total.toLocaleString('en-US')} artists` : at ? `, updated ${atText(at)}` : ''}`
  const top = ok ? shows.filter((s) => (s.status === 'onsale' || s.status === 'presale') && s.url).slice(0, 3) : []
  const months = ok ? monthGroups(shows.filter((s) => !top.includes(s))) : []
  const add = () => setForm({})
  const loc = home ? `${home.name}, ${radius} km` : ''
  const locChip = (size: number) => (
    <Chip data-popup="Where" onClick={() => setWhere(!where)} aria-expanded={where}>
      <Sym name="location_on" size={size} />
      {loc}
    </Chip>
  )

  const filters = FILTERS.map((f) => (
    <Chip key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}>
      {f.label}
      <span style={{ opacity: 0.7 }}>{near.filter(filterFn(f.id)).length}</span>
    </Chip>
  ))
  const empty = (icon: string, h: string, text: string, btns?: ReactNode) => (
    <div className="gem_">
      <Sym name={icon} size={56} />
      <h2>{h}</h2>
      <p>{text}</p>
      <div>{btns}</div>
    </div>
  )
  const change = (label: string, lead?: boolean) => (
    <Chip lead={lead} data-popup="Where" onClick={() => setWhere(!where)} aria-expanded={where}>
      <Sym name="location_on" />
      {label}
    </Chip>
  )
  const empties = (
    <>
      {ok && mine && !shows.length && empty('event_busy', 'Nothing here with this filter', 'The other shows are still in All.', <Chip lead onClick={() => setFilter('all')}>Show all</Chip>)}
      {ok &&
        !mine &&
        empty(
          'event_busy',
          `No shows within ${radius} km of ${home!.name}`,
          'Try a wider area, or another city.',
          <>
            {radius < 250 && (
              <Chip lead onClick={() => concertsStore.setRadius(250)}>
                Widen to 250 km
              </Chip>
            )}
            {change('Change city')}
          </>,
        )}
      {state === 'city' && empty('location_on', 'Where’s home?', 'Choose your city to see shows by your artists nearby.', change('Choose a city', true))}
      {state === 'first' && empty('hourglass_top', 'This takes a few minutes the first time', 'You can keep using the app. Shows appear here as they’re found.')}
      {state === 'conn' &&
        empty(
          'cloud_off',
          'Ticketmaster isn’t connected yet',
          'Shows come from there. You can still add your own.',
          <Chip lead onClick={add}>
            <Sym name="add" />
            Add a show
          </Chip>,
        )}
    </>
  )
  const alert = failed && (
    <div role="alert" className="pill" style={sx('margin-top: 28px; min-height: 72px; padding: 12px 14px 12px 24px; border-radius: 36px; display: flex; align-items: center; gap: 18px; font-size: 17px; line-height: 1.35')}>
      <Sym name="cloud_off" />
      <span style={{ flex: 1 }}>
        Couldn’t update
        <br />
        <span style={sx('color: var(--q); font-size: 15px')}>These dates are from {at ? atText(at).replace(/^on /, '') : 'before'}. Check with the venue before you travel.</span>
      </span>
      <Chip lead onClick={() => concertsStore.retry()}>
        Retry
      </Chip>
    </div>
  )
  const popups = (
    <>
      {where && <Where home={home} radius={radius} shows={built.all} onClose={() => setWhere(false)} />}
      {bill && <ActsPopup c={c} acts={bill.acts} when={[fullDay(bill), timeOf(bill), placeOf(bill)].filter(Boolean).join(', ')} onClose={() => setBill(null)} />}
      {form && <ShowForm c={c} show={form.show} city={home?.name ?? ''} onClose={() => setForm(null)} />}
    </>
  )
  const edit = (s: Show) => s.manual && setForm({ show: s.manual })
  // the pictures: everyone on the bill, or straight to the artist when there is only one
  const pics = (s: Show) => (s.acts.length > 1 ? setBill(s) : toAct(s.acts[0]))

  if (phone)
    return (
      <div className="ppg">
        <header className="phd">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1>Concerts</h1>
            <p role="status">{line}</p>
          </div>
          {ok && <Pb label="Add a show" icon="add" onClick={add} />}
        </header>
        {alert}
        {ok && (
          <div className="pfl flt" role="group" aria-label="Filters">
            {locChip(22)}
            {mine && filters}
          </div>
        )}
        {top.length > 0 && (
          <section className="psec">
            <div className="psh">
              <h2>Next on sale</h2>
            </div>
            <Carousel>
              {top.map((s) => (
                <div key={s.key} style={{ width: 312 }}>
                  <Poster s={s} c={c} onActs={() => pics(s)} />
                </div>
              ))}
            </Carousel>
          </section>
        )}
        {months.map((g) => (
          <section className="psec" key={g.key}>
            <div className="psh">
              <h2>{g.label}</h2>
            </div>
            {g.items.map((s) => (
              <PhoneRow key={s.key} s={s} c={c} home={home?.name ?? ''} onActs={() => pics(s)} onEdit={() => edit(s)} />
            ))}
          </section>
        ))}
        {empties}
        {ok && (
          <p className="pend" style={{ textAlign: 'left' }}>
            Ticket info from Ticketmaster
          </p>
        )}
        {popups}
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 28 }}>
      <div style={sx('display: flex; align-items: flex-end; gap: 12px')}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={sx('margin: 0; font-size: 48px; line-height: 1.15; font-weight: 400; letter-spacing: -.02em')}>Concerts</h1>
          <p role="status" style={sx('margin: 10px 0 0; color: var(--q); font-size: 18px')}>
            {line}
          </p>
        </div>
        {ok && (
          <>
            <Chip onClick={add}>
              <Sym name="add" />
              Add a show
            </Chip>
            {locChip(24)}
          </>
        )}
      </div>
      {alert}
      {ok && mine && (
        <div className="flt" role="group" aria-label="Filters" style={sx('display: flex; gap: 12px; margin-top: 32px')}>
          {filters}
        </div>
      )}
      {top.length > 0 && (
        <section style={{ marginTop: 48 }}>
          <h2 style={H2}>Next on sale</h2>
          <div className="g3">
            {top.map((s) => (
              <Poster key={s.key} s={s} c={c} onActs={() => pics(s)} />
            ))}
          </div>
        </section>
      )}
      {months.map((g) => (
        <section style={{ marginTop: 56 }} key={g.key}>
          <h2 style={H2}>{g.label}</h2>
          {g.items.map((s) => (
            <DeskRow key={s.key} s={s} c={c} onActs={() => pics(s)} onEdit={() => edit(s)} />
          ))}
        </section>
      ))}
      {empties}
      {ok && <p style={sx('margin: 48px 0 0; color: var(--q); font-size: 15px')}>Ticket info from Ticketmaster</p>}
      {popups}
    </div>
  )
}

/* ── One show ───────────────────────────────────────── */

function useShow(s: Show) {
  const toast = useToast()
  const st = useConcerts()
  const who = whoText(s.acts)
  const id = s.ev?.id
  const on = !!(id && st.doc.remind?.[id]?.[0])
  const start = s.ev?.saleStart
  return {
    who,
    tickets: () => s.url && openExternal(s.url),
    /** "Remind me", for shows whose sale has a date */
    remind:
      s.status === 'notyet' && id && start && new Date(start).getTime() > Date.now()
        ? {
            on,
            label: on ? 'Reminder on' : 'Remind me',
            icon: on ? 'notifications_active-fill' : 'notifications',
            press: () => {
              concertsStore.setReminder(id, on ? null : { at: start, who, place: placeOf(s), ...(s.url ? { url: s.url } : null) })
              toast.show({ text: on ? 'Reminder off' : `We’ll remind you on ${dayMonth(new Date(start))}` })
            },
          }
        : null,
    remove: () => {
      const m = s.manual!
      concertsStore.removeShow(m.id)
      toast.show({ text: `${who} removed`, action: { label: 'Undo', onClick: () => concertsStore.saveShow(m) } })
    },
  }
}

/** Their page, or their popup when they aren't in the library */
const toAct = (a: ShowArtist) => (a.id ? go(artistHref(a.id)) : guest.open({ id: a.dz, name: a.name, picture: a.img }))

/** The bill in one text that ends in "…" when it's long: never a row of shortened names */
const Names = ({ s }: { s: Show }) => (
  <span className="gns" title={s.acts.length > 2 ? whoText(s.acts) : undefined}>
    {s.acts.map((a, i) => (
      <span key={a.id ?? a.name}>
        <button type="button" className="arl gnm" onClick={() => toAct(a)}>
          {a.name}
        </button>
        {i < s.acts.length - 1 && ', '}
      </span>
    ))}
  </span>
)

function Faces({ s, c, onActs }: { s: Show; c: Catalogue; onActs: () => void }) {
  const phone = useIsPhone()
  // the desktop has room for three small pictures, the phone for four; the last place counts the rest
  const room = phone ? 4 : 3
  const n = s.acts.length
  const shown = s.acts.slice(0, n > room ? room - 1 : room)
  return (
    <div className={n > 2 ? 'gpc many' : 'gpc'}>
      {shown.map((a) => {
        const pic = actPic(c, a)
        return (
          <button key={a.id ?? a.name} type="button" onClick={onActs} aria-label={a.name} title={a.name}>
            {pic ? <Thumb pic={pic} /> : <span>{[...a.name][0]}</span>}
          </button>
        )
      })}
      {n > room && (
        <button type="button" className="gmb" onClick={onActs} title={whoText(s.acts.slice(room - 1))} aria-label={`${n - shown.length} more artists`}>
          <span className="gmo">+{n - shown.length}</span>
        </button>
      )}
    </div>
  )
}

function Status({ s }: { s: Show }) {
  const [text, icon, color] = status(s)
  return (
    <span className="gst" style={{ color }}>
      <Sym name={icon} size={20} />
      <span>{text}</span>
    </span>
  )
}

function Buttons({ s }: { s: Show }) {
  const x = useShow(s)
  if (canBuy(s))
    return (
      <Chip lead onClick={x.tickets} aria-label={`Tickets for ${x.who}`}>
        Tickets
      </Chip>
    )
  return (
    x.remind && (
      <Chip data-fx="pop" onClick={x.remind.press} aria-pressed={x.remind.on}>
        <Sym name={x.remind.icon} size={20} />
        {x.remind.label}
      </Chip>
    )
  )
}

function Poster({ s, c, onActs }: { s: Show; c: Catalogue; onActs: () => void }) {
  const phone = useIsPhone()
  return (
    <article className="card gcd">
      <button type="button" className="cov" onClick={onActs} aria-label={whoText(s.acts)}>
        <span className="art gart">
          {s.acts.slice(0, 3).map((a) => (
            <Picture key={a.id ?? a.name} pic={{ ...(actPic(c, a) ?? { icon: 'artist' }), round: false }} r="0" style={{ flex: 1, width: 'auto', minWidth: 0, height: '100%', aspectRatio: 'auto' }} />
          ))}
        </span>
      </button>
      <div className="gtx">
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="gdt">
            {fullDay(s)}
            {s.isNew && <span className="gnew">New</span>}
          </p>
          <h3>
            <Names s={s} />
          </h3>
          <p className="ss mm-1">{(phone ? [timeOf(s), s.venue, s.city, kmLabel(s.km)] : [s.venue, s.city, kmLabel(s.km), timeOf(s)]).filter(Boolean).join(', ')}</p>
        </div>
        <Buttons s={s} />
      </div>
    </article>
  )
}

const weekday = (s: Show) => {
  const o = { weekday: 'short' } as const
  return twoDays(s) ? `${say(noon(s.date), o)}–${say(noon(s.end!), o)}` : say(noon(s.date), o)
}

function DeskRow({ s, c, onActs, onEdit }: { s: Show; c: Catalogue; onActs: () => void; onEdit: () => void }) {
  const x = useShow(s)
  return (
    <div className="grow">
      <div className="gday">
        <b>{noon(s.date).getDate()}</b>
        <span>{weekday(s)}</span>
      </div>
      <Faces s={s} c={c} onActs={onActs} />
      <div style={{ minWidth: 0 }}>
        <div className="gn2">
          <Names s={s} />
          {s.isNew && <span className="gnew">New</span>}
        </div>
        {s.festival && <span className="mm-1 ss">{s.festival}</span>}
      </div>
      <div style={{ minWidth: 0 }}>
        <span className="mm-1">{placeOf(s)}</span>
        <span className="mm-1 ss">{kmLabel(s.km)}</span>
      </div>
      <span className="ss">{timeOf(s)}</span>
      <Status s={s} />
      <div className="gbt">
        {s.manual && (
          <>
            <Ib bare  fx={null} onClick={onEdit} label={`Edit ${x.who}`} title="Edit">
              <Sym name="edit" size={20} />
            </Ib>
            <Ib bare  fx={null} onClick={x.remove} label={`Remove ${x.who}`} title="Remove">
              <Sym name="delete" size={20} />
            </Ib>
          </>
        )}
        <Buttons s={s} />
      </div>
    </div>
  )
}

/** Day, one picture, three lines that never wrap (who, when and where, tickets), one button. */
function PhoneRow({ s, c, home, onActs, onEdit }: { s: Show; c: Catalogue; home: string; onActs: () => void; onEdit: () => void }) {
  const x = useShow(s)
  // the first of the bill with a picture stands for it; the rest are counted
  const face = s.acts.find((a) => actPic(c, a)) ?? s.acts[0]
  const pic = actPic(c, face)
  const place = s.city && s.city !== home ? placeOf(s) : (s.venue ?? '')
  const later = s.status === 'postponed'
  const [text, icon, color] = status(s)
  const line = (e: KeyboardEvent, run: () => void) => e.key === 'Enter' && run()
  return (
    <div className="pgg">
      <div className="pgd">
        <b>{noon(s.date).getDate()}</b>
        <span>{say(noon(s.date), { weekday: 'short' })}</span>
      </div>
      <button type="button" className="pgf" onClick={onActs} aria-label={x.who}>
        {pic ? <Thumb pic={pic} /> : <span>{[...face.name][0]}</span>}
        {s.acts.length > 1 && <i>+{s.acts.length - 1}</i>}
      </button>
      <div className="pgx">
        <p>
          {s.acts.map((a, i) => (
            <Fragment key={a.id ?? a.name}>
              {i > 0 && ', '}
              <span role="link" tabIndex={0} onClick={() => toAct(a)} onKeyDown={(e) => line(e, () => toAct(a))}>
                {a.name}
              </span>
            </Fragment>
          ))}
        </p>
        <small>{[later ? '' : s.time, place].filter(Boolean).join(', ')}</small>
        <span className="gst" style={{ color }}>
          <Sym name={icon} size={18} />
          <span>{later ? `${text}, no new date yet` : text}</span>
        </span>
      </div>
      {canBuy(s) && (
        <button type="button" className="pcr" onClick={x.tickets} aria-label={`Tickets for ${x.who}`}>
          <Sym name="confirmation_number" />
        </button>
      )}
      {x.remind && (
        <button type="button" className="pcr" onClick={x.remind.press} aria-pressed={x.remind.on} aria-label={x.remind.label}>
          <Sym name={x.remind.icon} />
        </button>
      )}
      {s.manual && (
        <button type="button" className="pcr" onClick={onEdit} aria-label={`Edit ${x.who}`}>
          <Sym name="edit" size={22} />
        </button>
      )}
    </div>
  )
}
