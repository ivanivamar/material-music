/** Releases: new music from the artists you follow. A row opens its details; Followed artists is a popup. */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { canPreview, loadPreviews, playRelease, useReleaseActions, type ReleaseActions } from '../pages/releases/parts'
import { typeWord } from '../pages/releases/relText'
import { useContextState } from '../pages/library/playback'
import { useTrackGesture } from '../components/list/useTrackGesture'
import { href, replace } from '../shell/routes'
import { useOnline } from '../state/downloads'
import { useHistory } from '../state/history'
import { useLibrary, type Catalogue } from '../state/library'
import { playerStore } from '../state/player'
import { stopPreview } from '../state/preview'
import { nextSweepAt, releasesStore, sweepTargets, useReleases } from '../state/releases'
import { buildFeed, countdown, isOwned, type FeedItem } from '../state/releaseViews'
import { useIsPhone } from '../state/viewport'
import { Chip, Ib, MenuRow, Pb, Picture, Sym, cx, sx } from './kit'
import { Followed } from './Followed'
import { Wishlist } from './Wishlist'
import { useDiscovery, wishAlbums, wishList } from '../state/discovery'
import { Details } from './ReleaseDetails'
import { relFactsText, relPic, relSay, whenText } from './release'
import { atText, midnight, usePreviewOf } from './rows'
import { useOutside } from './outside'

type Kind = 'all' | 'album' | 'short'
let sessionKind: Kind = 'all'
const DAY = 86_400_000
const H2 = sx('margin: 0 0 16px; font-size: 28px; line-height: 1.2; font-weight: 450')

/** Seen by the user (a release that's partly in the library follows its stored mark). */
const isSeen = (it: FeedItem) => it.status === 'seen' || (isOwned(it.status) && it.mark === 'seen')
type Open = { rel: string } | 'artists' | 'wish' | null
function fromHash(): Open {
  const h = window.location.hash
  if (h.includes('?artists')) return 'artists'
  const m = /\?rel=([^&]+)/.exec(h)
  try {
    return m ? { rel: decodeURIComponent(m[1]) } : null
  } catch {
    return null
  }
}

export function Releases() {
  const { data } = useLibrary()
  return data ? <Page c={data} /> : null
}

function Page({ c }: { c: Catalogue }) {
  const rs = useReleases()
  const history = useHistory()
  const phone = useIsPhone()
  const online = useOnline()
  const feed = buildFeed(rs.doc, c, history.plays, rs.prefs)
  const artists = useMemo(() => sweepTargets(c, rs.doc).length, [c, rs.doc])
  const [kind, setKindState] = useState<Kind>(sessionKind)
  const setKind = (k: Kind) => ((sessionKind = k), setKindState(k))
  const [open, setOpen] = useState<Open>(fromHash)
  const [menu, setMenu] = useState<string | null>(null)
  const old = rs.prefs.status !== 'new'
  const setOld = () => releasesStore.setPrefs({ status: old ? 'new' : 'all' })

  // Home, notifications and Settings open a release or the artists by address
  useEffect(() => {
    const take = () => {
      const o = fromHash()
      if (!o) return
      setOpen(o)
      replace(href('new'))
    }
    take()
    window.addEventListener('hashchange', take)
    return () => window.removeEventListener('hashchange', take)
  }, [])
  // a preview doesn't follow you out of here
  useEffect(() => () => stopPreview(), [])
  useEffect(() => {
    if (releasesStore.due()) void releasesStore.sweep()
    else void releasesStore.fillDetails()
  }, [])
  useOutside(!!menu, (el) => !!el.closest('.rrow.up'), () => setMenu(null))
  useEffect(() => {
    if (!menu) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), setMenu(null))
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
    }
  }, [menu])

  const act = useReleaseActions({ onDismissed: (id) => (setMenu(null), setOpen((o) => (o && typeof o === 'object' && o.rel === id ? null : o))) })

  const view = useMemo(() => {
    const live = feed.all.filter((it) => it.visible && (kind === 'all' || (kind === 'album') === (it.rel.type !== 'ep' && it.rel.type !== 'single')))
    const out = live.filter((it) => !it.upcoming)
    const list = old ? out : out.filter((it) => it.status === 'acq' || !isSeen(it))
    const t0 = midnight(Date.now())
    const week = t0 - 6 * DAY
    const d = new Date(t0)
    const month = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    return {
      soon: live.filter((it) => it.upcoming).sort((a, b) => a.day - b.day),
      seen: out.filter(isSeen).length,
      any: feed.all.some((it) => it.visible && !it.upcoming),
      groups: [
        { h: 'This week', items: list.filter((it) => it.day >= week) },
        { h: 'Earlier this month', items: list.filter((it) => it.day < week && it.day >= month) },
        { h: 'Older', items: list.filter((it) => it.day < Math.min(week, month)) },
      ].filter((g) => g.items.length),
    }
  }, [feed, kind, old])

  useDiscovery()
  const wants = wishList().length + wishAlbums().length
  const sw = rs.sweeping
  const at = rs.doc.sweep.at
  const n = artists.toLocaleString('en-US')
  const line = sw ? `Checking ${sw.done.toLocaleString('en-US')} of ${sw.total.toLocaleString('en-US')} artists` : `New music from the artists you follow${at ? `. ${online && !rs.error ? 'Checked' : 'Last checked'} ${atText(at)}` : ''}`
  const check = () => !sw && online && void releasesStore.sweep({ manual: true, resume: !!rs.error })
  const first = !at && !sw && !view.groups.length && !view.soon.length
  const filters = !first
  const nothing = !view.groups.length && !sw
  const none = nothing && kind !== 'all' && view.any
  const clear = nothing && !none && !first
  const item = typeof open === 'object' && open ? feed.byId.get(open.rel) : undefined
  const show = (it: FeedItem) => (setMenu(null), setOpen({ rel: it.rel.id }))

  const alert = (icon: string, head: string, text: string, end?: ReactNode) => (
    <div role="alert" className="pill" style={sx('margin-top: 28px; min-height: 72px; padding: 12px 14px 12px 24px; border-radius: 36px; display: flex; align-items: center; gap: 18px; font-size: 17px; line-height: 1.35')}>
      <Sym name={icon} />
      <span style={{ flex: 1 }}>
        {head}
        <br />
        <span style={sx('color: var(--q); font-size: 15px')}>{text}</span>
      </span>
      {end}
    </div>
  )
  const alerts = (
    <>
      {!online && alert('cloud_off', 'You’re offline', `${at ? `This is what was found ${atText(at)}. ` : ''}Music you own still plays; previews need a connection.`)}
      {online && !sw && rs.error && alert('error', `The last check stopped at artist ${rs.error.reached.toLocaleString('en-US')} of ${rs.error.total.toLocaleString('en-US')}`, 'MusicBrainz didn’t answer. What was found before is below.', <Chip lead onClick={check}>Retry</Chip>)}
    </>
  )
  const chip = (k: Kind, l: string) => (
    <Chip onClick={() => setKind(k)} aria-pressed={kind === k} style={sx('white-space: nowrap; flex: none')}>
      {l}
    </Chip>
  )
  const seen = (
    <Chip onClick={setOld} aria-pressed={old} style={sx('white-space: nowrap; flex: none')}>
      Show seen <span style={{ color: 'var(--q)' }}>{view.seen || ''}</span>
    </Chip>
  )
  const empty = (h: string, text: string, btn?: ReactNode) => (
    <div style={sx('padding: 88px 0 40px; text-align: center')}>
      <p style={sx('margin: 0; font-size: 34px; line-height: 1.2')}>{h}</p>
      <p style={sx('margin: 12px auto 28px; max-width: 520px; color: var(--q); font-size: 18px; line-height: 1.45')}>{text}</p>
      {btn}
    </div>
  )
  const big = phone ? undefined : 'big'
  const empties = (
    <>
      {first && empty('Nothing checked yet', phone ? 'New albums, singles and EPs from your artists appear here.' : `Material Music looks for new albums, singles and EPs from your ${n} artists once a day. The first check takes a few minutes.`, <Chip lead className={big} onClick={check} disabled={!online}>Check now</Chip>)}
      {clear && empty('You’re all caught up', `The next check is ${atText(nextSweepAt())}.`, !old && view.seen > 0 && <Chip className={big} onClick={setOld}>Show seen</Chip>)}
      {none && empty('Nothing with these filters', 'There are releases of other types.', <Chip className={big} onClick={() => setKind('all')}>Show all</Chip>)}
    </>
  )
  const popups = (
    <>
      {open === 'wish' && <Wishlist c={c} onClose={() => setOpen(null)} />}
      {open === 'artists' && <Followed c={c} onClose={() => setOpen(null)} />}
      {item && <Details key={item.rel.id} item={item} c={c} act={act} onClose={() => setOpen(null)} />}
    </>
  )

  if (phone)
    return (
      <div className="ppg">
        <header className="phd">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1>Releases</h1>
            <p role="status">{line}</p>
          </div>
          <Pb label="Check now" onClick={check} disabled={!online} aria-busy={!!sw}>
            <span className={sw ? 'spin' : undefined} style={{ display: 'flex' }}>
              <Sym name="sync" />
            </span>
          </Pb>
          <Pb label="Wishlist" className="wbt" aria-label={wants ? `Wishlist, ${wants}` : 'Wishlist'} onClick={() => setOpen('wish')}>
            <Sym name="bookmark" />
            {wants > 0 && <i aria-hidden="true">{wants}</i>}
          </Pb>
          <Pb label="Followed artists" icon="group" onClick={() => setOpen('artists')} />
        </header>
        {alerts}
        {filters && (
          <div className="pfl flt" role="group" aria-label="Filters">
            {chip('all', 'All')}
            {chip('album', 'Albums')}
            {chip('short', 'Singles and EPs')}
            {seen}
          </div>
        )}
        {view.soon.length > 0 && (
          <section className="psec">
            <div className="psh">
              <h2>Coming soon</h2>
            </div>
            {view.soon.map((it) => (
              <div className="prl" key={it.rel.id}>
                <PhoneMain it={it} c={c} sub={`${artistOf(it)}, ${lower(typeWord(it))}`} end={<span className="el ss" style={{ color: 'var(--ink)' }}>{soonText(it)}</span>} onClick={() => show(it)} />
                <button type="button" className="pcr" onClick={() => act.remind(it)} aria-label={remindLabel(it)} aria-pressed={it.reminded}>
                  <Sym name={it.reminded ? 'notifications_active-fill' : 'notifications'} />
                </button>
              </div>
            ))}
          </section>
        )}
        {view.groups.map((g) => (
          <section className="psec" key={g.h}>
            <div className="psh">
              <h2>{g.h}</h2>
            </div>
            {g.items.map((it) => (
              <PhoneRow key={it.rel.id} it={it} c={c} act={act} online={online} onOpen={() => show(it)} />
            ))}
          </section>
        ))}
        {empties}
        {popups}
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 28 }}>
      <div style={sx('display: flex; align-items: flex-end; gap: 12px')}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={sx('margin: 0; font-size: 48px; line-height: 1.15; font-weight: 400; letter-spacing: -.02em')}>Releases</h1>
          <p role="status" style={sx('margin: 10px 0 0; color: var(--q); font-size: 18px')}>
            {line}
          </p>
        </div>
        <Chip className="pvb" onClick={check} disabled={!online} aria-busy={!!sw} style={{ flex: 'none' }}>
          <b aria-hidden="true" style={{ width: sw?.total ? `${(sw.done / sw.total) * 100}%` : 0 }} />
          <Sym name="sync" />
          Check now
        </Chip>
        <Chip data-popup="Wishlist" onClick={() => setOpen(open === 'wish' ? null : 'wish')} aria-pressed={open === 'wish'} style={sx('white-space: nowrap; flex: none')}>
          <Sym name="bookmark" />
          Wishlist
          {wants > 0 && <span className="wnum">{wants}</span>}
        </Chip>
        <Chip data-popup="Followed artists" onClick={() => setOpen(open === 'artists' ? null : 'artists')} aria-pressed={open === 'artists'} style={sx('white-space: nowrap; flex: none')}>
          <Sym name="group" />
          Followed artists
        </Chip>
      </div>
      {alerts}
      {filters && (
        <div className="flt" role="group" aria-label="Filters" style={sx('display: flex; gap: 12px; margin-top: 32px')}>
          {chip('all', 'All')}
          {chip('album', 'Albums')}
          {chip('short', 'Singles and EPs')}
          <span style={{ flex: 1 }} />
          {seen}
        </div>
      )}
      {view.soon.length > 0 && (
        <section style={{ marginTop: 56 }}>
          <h2 style={H2}>Coming soon</h2>
          <div style={sx('display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px')}>
            {view.soon.map((it) => (
              <div className="uprow" key={it.rel.id}>
                <button type="button" className="rmain" onClick={() => show(it)} aria-label={`${it.rel.t}, details`}>
                  <Picture pic={relPic(it, c)} r="16px" style={{ width: 72, height: 72, flex: 'none' }} />
                  <span style={sx('min-width: 0; line-height: 1.3')}>
                    <Line size={18}>{it.rel.t}</Line>
                    <Line size={15} quiet>
                      {artistOf(it)}, {lower(typeWord(it))}
                    </Line>
                    <span className="mm-1" style={{ marginTop: 2, fontSize: 15 }}>
                      {soonText(it)}
                    </span>
                  </span>
                </button>
                <Chip data-fx="pop" onClick={() => act.remind(it)} aria-label={remindLabel(it)} aria-pressed={it.reminded} style={sx('min-height: 44px; padding: 0 18px 0 14px; gap: 8px; border-radius: 22px; white-space: nowrap; flex: none')}>
                  <Sym name={it.reminded ? 'notifications_active-fill' : 'notifications'} size={22} />
                  {it.reminded ? 'Reminder on' : 'Remind me'}
                </Chip>
              </div>
            ))}
          </div>
        </section>
      )}
      {view.groups.map((g) => (
        <section style={{ marginTop: 56 }} key={g.h}>
          <h2 style={H2}>{g.h}</h2>
          {g.items.map((it) => (
            <DeskRow key={it.rel.id} it={it} c={c} act={act} online={online} open={menu === it.rel.id} onMenu={(o) => setMenu(o ? it.rel.id : null)} onOpen={() => show(it)} />
          ))}
        </section>
      ))}
      {empties}
      {popups}
    </div>
  )
}

/* ── Rows ───────────────────────────────────────────── */

const artistOf = (it: FeedItem) => it.owners.map((o) => o.name).join(', ') || it.rel.a
const lower = (t: string) => (t === 'EP' ? t : t.toLowerCase())
/** "In 6 days, 1 January" */
const soonText = (it: FeedItem) => (it.rel.date.split('-').length < 3 ? countdown(it) : `${countdown(it)}, ${new Date(it.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`)
const remindLabel = (it: FeedItem) => `${it.reminded ? 'Reminder on for' : 'Remind me about'} ${it.rel.t}`

const Line = ({ children, size, quiet }: { children: ReactNode; size: number; quiet?: boolean }) => (
  <span className="mm-1" style={{ fontSize: size, color: quiet ? 'var(--q)' : undefined }}>
    {children}
  </span>
)

/** New · Seen · Matching · 4 of 12 songs · In library, with its icon. */
export function Say({ it }: { it: FeedItem }) {
  const s = relSay(it)
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: s.on ? 'var(--blue)' : 'var(--q)', whiteSpace: 'nowrap' }}>
      <span className={s.spin ? 'spin' : undefined} style={{ display: 'flex' }}>
        <Sym name={s.icon} size={20} />
      </span>
      {s.text}
    </span>
  )
}

/** What the row's button does: play what you own, else a 30-second preview. */
export function useRelease(it: FeedItem, online: boolean) {
  const own = isOwned(it.status) && !!it.match?.trackIds.length
  const ctx = useContextState('album', it.match?.albumId ?? '')
  const p = usePreviewOf(it.rel.id, () =>
    loadPreviews(it).then((dz) => {
      const j = dz ? dz.tracks.findIndex((t) => t.p) : -1
      return dz && j >= 0 ? { key: `${it.rel.id}#${j}`, url: dz.tracks[j].p! } : null
    }),
  )
  const on = own ? ctx.active && ctx.playing : p.on
  const label = own ? (on ? 'Pause' : 'Play') : on ? 'Stop' : 'Preview'
  return {
    label,
    aria: `${label} ${it.rel.t}`,
    icon: on ? (own ? 'pause-fill' : 'stop-fill') : 'play_arrow-fill',
    pct: own ? 0 : p.pct,
    off: !own && (!online || !canPreview(it)),
    busy: p.busy,
    go: own ? () => (ctx.active ? playerStore.toggle() : playRelease(it)) : p.press,
  }
}

function DeskRow({ it, c, act, online, open, onMenu, onOpen }: { it: FeedItem; c: Catalogue; act: ReleaseActions; online: boolean; open: boolean; onMenu: (open: boolean) => void; onOpen: () => void }) {
  const p = useRelease(it, online)
  const run = (fn: (it: FeedItem) => void) => () => (onMenu(false), fn(it))
  return (
    <div className={cx('rrow', open && 'up')} onContextMenu={(e) => (e.preventDefault(), onMenu(true))}>
      <button type="button" className="rmain" onClick={onOpen} aria-label={`${it.rel.t}, details`}>
        <Picture pic={relPic(it, c)} r="16px" style={{ width: 72, height: 72, flex: 'none' }} />
        <span style={sx('min-width: 0; line-height: 1.3')}>
          <Line size={18}>{it.rel.t}</Line>
          <Line size={15} quiet>
            {artistOf(it)}
          </Line>
        </span>
      </button>
      <span className="rq">{relFactsText(it)}</span>
      <span className="rq">{whenText(it)}</span>
      <Say it={it} />
      <Chip className="pvb" onClick={p.go} aria-label={p.aria} disabled={p.off} aria-busy={p.busy || undefined} style={sx('width: 128px; min-height: 44px; padding: 0 16px 0 12px; gap: 8px; border-radius: 22px; flex: none')}>
        <b aria-hidden="true" style={{ width: `${p.pct}%` }} />
        <Sym name={p.icon} size={22} />
        {p.label}
      </Chip>
      <Ib label={`More for ${it.rel.t}`} icon="more_horiz" aria-expanded={open} onClick={() => onMenu(!open)} />
      {open && (
        <div className="pill pop" role="menu" aria-label={`More for ${it.rel.t}`} style={sx('position: absolute; z-index: 6; right: 12px; top: calc(100% - 14px); width: 240px; padding: 8px; border-radius: 32px; transform-origin: 90% 0; display: grid; gap: 4px')}>
          <MenuRow icon="info" onClick={onOpen}>
            Details
          </MenuRow>
          {(!isOwned(it.status) || it.status === 'part') && it.status !== 'acq' && (
            <MenuRow icon="library_add_check" onClick={run(act.got)}>
              I’ve got it
            </MenuRow>
          )}
          {it.status === 'new' && (
            <MenuRow icon="check" onClick={run(act.toggleSeen)}>
              Mark as seen
            </MenuRow>
          )}
          {it.status === 'seen' && (
            <MenuRow icon="undo" onClick={run(act.toggleSeen)}>
              Mark as new
            </MenuRow>
          )}
          {it.status === 'acq' && (
            <MenuRow icon="close" onClick={run(act.got)}>
              Stop looking
            </MenuRow>
          )}
          <MenuRow icon="visibility_off" onClick={run(act.dismiss)}>
            Dismiss
          </MenuRow>
        </div>
      )}
    </div>
  )
}

function PhoneMain({ it, c, sub, end, onClick }: { it: FeedItem; c: Catalogue; sub: string; end: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="rmain" onClick={onClick} aria-label={`${it.rel.t}, details`}>
      <Picture pic={relPic(it, c)} r="17px" style={{ width: 72, height: 72, flex: 'none' }} />
      <span className="ptx">
        <span className="el">{it.rel.t}</span>
        <span className="el ss">{sub}</span>
        {end}
      </span>
    </button>
  )
}

/** Swipe right: seen or new again. Swipe left: dismiss. Hold: details. */
function PhoneRow({ it, c, act, online, onOpen }: { it: FeedItem; c: Catalogue; act: ReleaseActions; online: boolean; onOpen: () => void }) {
  const p = useRelease(it, online)
  const canMark = it.status === 'new' || it.status === 'seen'
  const g = useTrackGesture({ enabled: true, exclude: '.pcr', onHold: onOpen, onLike: canMark ? () => act.toggleSeen(it) : undefined, onRemove: () => act.dismiss(it) })
  return (
    <div className="mm-swipe">
      {g.dx !== 0 && (
        <span className={cx('mm-under', g.dx < 0 && 'rm')} aria-hidden>
          <Sym name={g.dx < 0 ? 'visibility_off' : it.status === 'seen' ? 'undo' : 'check'} />
        </span>
      )}
      <div className="prl mm-sw" style={{ transform: g.dx ? `translateX(${g.dx}px)` : undefined, ...(g.swiping ? { transition: 'none', background: 'var(--bg)' } : null) }} onPointerDown={g.down} onPointerMove={g.move} onPointerUp={g.end} onPointerCancel={g.end} onClickCapture={g.clickCapture} onContextMenu={(e) => e.preventDefault()}>
        <PhoneMain
          it={it}
          c={c}
          sub={`${artistOf(it)}, ${lowerFirst(whenText(it))}`}
          end={
            <span className="pst">
              <Say it={it} />
            </span>
          }
          onClick={onOpen}
        />
        <button type="button" className="pcr" onClick={p.go} aria-label={p.aria} disabled={p.off} aria-busy={p.busy || undefined}>
          <Sym name={p.icon} />
        </button>
      </div>
    </div>
  )
}
const lowerFirst = (t: string) => (/^(Today|Yesterday)$/.test(t) ? t.toLowerCase() : t)
