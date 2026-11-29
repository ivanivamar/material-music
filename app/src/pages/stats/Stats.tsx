/**
 * Recap (DS StatsPage): `#/stats`, `#/stats/2026`, `#/stats/2026-10`. Your listening, counted from your own
 * plays on every device (state/stats.ts): a year or one month of it. Totals with the top artist's glow,
 * listening over time (bars you click to open a month), the first play, top artists, genres, albums and
 * songs, and month by month for a year. Share turns the year into a story-size image (ShareRecap).
 */
import { useEffect, useState } from 'react'
import { Art, Button, Chip, Empty, Glow, IconButton, StickyTitle, artistArt, useToast } from '../../components/ui'
import { Icon } from '../../design/icons'
import { createPlaylist } from '../../actions/ops'
import { actions } from '../../actions/actions'
import { historyStore, useHistory } from '../../state/history'
import { useLibrary, type Catalogue } from '../../state/library'
import { MONTHS, MONTHS_SHORT, fmtListen, fmtPlayedAt, parsePeriod, periodIndex, periodKey, periodStats, periodGenres, yearByMonth, type Period, type PeriodStats } from '../../state/stats'
import { fmtN, plural } from '../../state/views'
import { albumHref, artistHref, replace, statsHref } from '../../shell/routes'
import { genreResolver, useGenres } from '../../state/genres'
import { playList, useNowPlaying } from '../library/playback'
import { useIsPhone } from '../../state/viewport'
import { ShareRecapButton } from './ShareRecap'

/** The period to show when the URL doesn't name one (or names one without plays). */
function defaultPeriod(years: number[], now: Date): Period {
  // early January: last year is the interesting one until this year has some weight
  if (now.getMonth() === 0 && years.includes(now.getFullYear() - 1)) return { year: now.getFullYear() - 1, month: null }
  return { year: years.includes(now.getFullYear()) ? now.getFullYear() : (years[0] ?? now.getFullYear()), month: null }
}

const monthYear = (sec: number) => new Date(sec * 1000).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const hoursOf = (s: number) => Math.round(s / 3600)
const daysHours = (s: number) => {
  const h = Math.floor(s / 3600)
  return `${plural(Math.floor(h / 24), 'day', 'days')} and ${plural(h % 24, 'hour', 'hours')}`
}
const scrollTop = () => document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' })

export function Stats({ period: raw }: { period: string | null }) {
  const { data } = useLibrary()
  const history = useHistory()
  const phone = useIsPhone()
  // only the day matters here ("so far", future bars); a stats page isn't left open across midnight
  const [now] = useState(() => new Date())

  useEffect(() => {
    void historyStore.sync({ minAge: 60_000 })
  }, [])

  if (!data) return null
  const index = periodIndex(data, history.plays)
  const period = parsePeriod(raw) ?? defaultPeriod(index.years, now)
  const stats = periodStats(data, history.plays, period)
  const firstEver = history.plays.find((p) => data.tracks[p.trackId])?.at ?? null

  const go = (p: Period) => {
    replace(statsHref(periodKey(p)))
    scrollTop()
  }
  const isYear = period.month == null
  const label = isYear ? `${period.year}` : `${MONTHS[period.month!]} ${period.year}`
  const thisYear = period.year === now.getFullYear()
  const current = thisYear && (isYear || period.month === now.getMonth())

  // years to offer: every year with plays, plus the one being shown
  const years = [...new Set([...index.years, period.year])].sort((a, b) => a - b)
  const months = index.months.get(period.year) ?? new Set<number>()
  const since = firstEver ? `counting since ${monthYear(firstEver)}` : null
  const left = Math.ceil((new Date(now.getFullYear() + 1, 0, 1).getTime() - now.getTime()) / 86400000)
  const sub = isYear ? [current ? `${plural(left, 'day', 'days')} left in the year` : 'The whole year', since].filter(Boolean).join(' · ') : current ? 'This month so far' : 'The whole month'

  const share = (small?: boolean) => (isYear && stats.plays > 0 ? <ShareRecapButton year={period.year} compact={phone} small={small} /> : null)

  return (
    <div className={`sn-st ${phone ? 'is-phone' : ''}`}>
      <StickyTitle title={`Your ${label}`} sub={stats.plays ? `${plural(hoursOf(stats.seconds), 'hour', 'hours')} of music` : undefined}>
        {!phone && share(true)}
      </StickyTitle>
      <header className="sn-st-head">
        <div className="sn-st-head-text">
          <span className="sn-st-k">{isYear ? (current ? 'Recap · so far' : 'Recap') : 'Recap · one month'}</span>
          <h1>Your {label}</h1>
          <p>{sub}</p>
        </div>
        {isYear ? (
          share()
        ) : (
          <Button variant="outlined" size={phone ? 'sm' : undefined} icon="arrow_back" onClick={() => go({ year: period.year, month: null })}>
            {phone ? String(period.year) : `All of ${period.year}`}
          </Button>
        )}
      </header>

      <div className="sn-st-period">
        <div className="sn-st-years" role="group" aria-label="Year">
          {years.map((y) => (
            <button key={y} type="button" className={`sn-st-year ${y === period.year ? 'is-on' : ''}`} aria-pressed={y === period.year} onClick={() => go({ year: y, month: null })}>
              {y}
            </button>
          ))}
        </div>
        <div className="sn-st-months" role="group" aria-label="Month">
          <Chip selected={isYear} onClick={() => go({ year: period.year, month: null })}>
            All year
          </Chip>
          {MONTHS_SHORT.map((m, i) => {
            const future = thisYear && i > now.getMonth()
            if ((future || !months.has(i)) && period.month !== i)
              return (
                <span key={m} className="sn-st-month-off" title={future ? 'Still to come' : 'Nothing counted'}>
                  {m}
                </span>
              )
            return (
              <Chip key={m} selected={period.month === i} onClick={() => go({ year: period.year, month: i })}>
                {m}
              </Chip>
            )
          })}
        </div>
      </div>

      {stats.plays === 0 ? (
        <Empty
          icon="schedule"
          title={history.plays.length ? `No plays in ${label}` : 'Nothing counted yet'}
          body={history.plays.length ? 'Pick another month or year above.' : 'A song counts once you’ve heard 30 seconds of it, on any device. Your top artists, albums and songs show up here as you listen.'}
        />
      ) : (
        <StatsBody c={data} stats={stats} label={label} now={now} phone={phone} onPick={(m) => go({ year: period.year, month: m })} />
      )}
    </div>
  )
}

function StatsBody({ c, stats, label, now, phone, onPick }: { c: Catalogue; stats: PeriodStats; label: string; now: Date; phone: boolean; onPick: (month: number) => void }) {
  const history = useHistory()
  const isYear = stats.period.month == null
  const { year, month } = stats.period
  const top = stats.topArtists[0]?.item
  // the line under the hours: how it compares with last year, or the daily average for a month
  let line: string
  if (isYear) {
    const prev = periodStats(c, history.plays, { year: year - 1, month: null })
    const up = prev.seconds > 0 ? Math.round((stats.seconds / prev.seconds - 1) * 100) : null
    line = [daysHours(stats.seconds), up == null ? null : `${up >= 0 ? 'up' : 'down'} ${Math.abs(up)}% on ${year - 1}`].filter(Boolean).join(' · ')
  } else {
    const dim = new Date(year, month! + 1, 0).getDate()
    const days = year === now.getFullYear() && month === now.getMonth() ? now.getDate() : dim
    line = `About ${fmtListen(stats.seconds / Math.max(1, days))} a day`
  }
  const totals: [string, number][] = [
    ['Plays', stats.plays],
    ['Songs', stats.tracks],
    ['Albums', stats.albums],
    ['Artists', stats.artists],
    ['Days', stats.days],
  ]
  return (
    <>
      <section className="sn-st-hero has-glow">
        <Glow fileId={top?.image?.id ?? stats.topAlbums[0]?.item.cover} v={top?.image?.v} className="sn-st-hero-glow" />
        <div className="sn-st-hours">
          <b>{fmtN(hoursOf(stats.seconds))}</b>
          <div>
            <span className="t">hours of music</span>
            <span className="s">{line}</span>
          </div>
        </div>
        <div className="sn-st-totals">
          {totals.map(([k, n]) => (
            <div key={k}>
              <b>{fmtN(n)}</b>
              <span>{k}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="sn-st-split">
        <section className="sn-st-card sn-st-chart">
          <div className="sn-st-sechead">
            <h2>{isYear ? 'Listening by month' : 'Listening by day'}</h2>
            {stats.peak >= 0 && <span className="sn-st-k">Peak · {isYear ? MONTHS[stats.peak] : `${stats.peak + 1} ${MONTHS_SHORT[month!]}`}</span>}
          </div>
          <Bars stats={stats} now={now} onPick={isYear ? onPick : undefined} />
          {isYear && (
            <p className="sn-st-hint">
              <Icon name="touch_app" />
              Pick a month to see it on its own
            </p>
          )}
        </section>
        {stats.firstPlay && <FirstPlay c={c} stats={stats} label={label} />}
      </div>

      <TopArtists stats={stats} />
      <div className="sn-st-split sn-st-split--even">
        <TopGenres c={c} stats={stats} />
        <TopAlbums stats={stats} />
      </div>
      <TopSongs c={c} stats={stats} label={label} phone={phone} />
      {isYear && <MonthByMonth c={c} year={year} now={now} onPick={onPick} />}

      <p className="sn-st-note">Counts plays from every device after 30 seconds. Time listened counts each play as the length of the song.</p>
    </>
  )
}

/* ── Bars: months of the year / days of the month ─── */

function Bars({ stats, now, onPick }: { stats: PeriodStats; now: Date; onPick?: (month: number) => void }) {
  const max = Math.max(1, ...stats.buckets.map((b) => b.seconds))
  const isYear = stats.period.month == null
  return (
    <div className={`sn-st-bars ${isYear ? '' : 'is-days'}`}>
      {stats.buckets.map((b, i) => {
        const name = isYear ? MONTHS[i]! : `${i + 1} ${MONTHS[stats.period.month!]}`
        const future = isYear
          ? stats.period.year === now.getFullYear() && i > now.getMonth()
          : stats.period.year === now.getFullYear() && stats.period.month === now.getMonth() && i + 1 > now.getDate()
        const lab = isYear ? MONTHS_SHORT[i] : i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : ''
        const peak = i === stats.peak
        const title = future ? `${name} · still to come` : b.plays ? `${name} · ${fmtListen(b.seconds)} · ${plural(b.plays, 'play', 'plays')}` : `${name} · no plays`
        const inner = (
          <>
            <span className="col">
              <i style={{ height: future || !b.seconds ? '0%' : `${Math.max(2, (b.seconds / max) * 100)}%` }} />
              {peak && isYear && <em>{hoursOf(b.seconds)} h</em>}
            </span>
            <span className="lab">{lab}</span>
          </>
        )
        const cls = `sn-st-bar ${peak ? 'is-peak' : ''} ${future ? 'is-future' : ''}`
        return onPick && b.plays && !future ? (
          <button key={i} type="button" className={cls} title={title} aria-label={title} onClick={() => onPick(i)}>
            {inner}
          </button>
        ) : (
          <div key={i} className={cls} title={title}>
            {inner}
          </div>
        )
      })}
    </div>
  )
}

/* ── First play of the period ─────────────────────── */

function FirstPlay({ c, stats, label }: { c: Catalogue; stats: PeriodStats; label: string }) {
  const fp = stats.firstPlay!
  const album = c.albums[fp.track.albumId]
  const now = useNowPlaying()
  const which = stats.period.month == null ? label : MONTHS[stats.period.month]
  return (
    <section className="sn-st-card sn-st-first has-glow">
      <Glow fileId={album?.cover} />
      <div className="sn-st-sechead">
        <h2>First play of {which}</h2>
        <span className="sn-st-k">{fmtPlayedAt(fp.at)}</span>
      </div>
      <div className="sn-st-first-art">
        <Art fileId={album?.cover} playing={now.id === fp.track.id} />
        <IconButton
          icon="play_arrow"
          variant="play"
          label={`Play ${fp.track.title}`}
          onClick={() => playList([fp.track.id], { kind: 'library', id: `stats-first-${periodKey(stats.period)}`, label: `Library · First play of ${which}` })}
        />
      </div>
      <b>{fp.track.title}</b>
      <span>
        {album ? (
          <>
            <a href={artistHref(album.artistId)}>{fp.track.artist}</a> · <a href={albumHref(album.id)}>{album.title}</a>
          </>
        ) : (
          fp.track.artist
        )}
      </span>
    </section>
  )
}

/* ── Top artists / genres / albums / songs ────────── */

function More({ all, n, onClick }: { all: boolean; n: number; onClick: () => void }) {
  return (
    <Button variant="text" size="sm" onClick={onClick}>
      {all ? 'Show fewer' : `Show ${n}`}
    </Button>
  )
}

function TopArtists({ stats }: { stats: PeriodStats }) {
  const [all, setAll] = useState(false)
  const list = stats.topArtists
  if (!list.length) return null
  return (
    <section className="sn-st-sec">
      <div className="sn-st-sechead">
        <h2>Top artists</h2>
        <div className="sn-st-sechead-acts">
          <span className="sn-st-k">By plays</span>
          {list.length > 5 && <More all={all} n={Math.min(20, list.length)} onClick={() => setAll((v) => !v)} />}
        </div>
      </div>
      <div className="sn-st-artists">
        {list.slice(0, all ? 20 : 5).map((r, i) => (
          <a key={r.item.id} href={artistHref(r.item.id)} className={`sn-st-artist ${i === 0 ? 'is-first' : ''}`}>
            <span className="sn-st-artist-art">
              <Art {...artistArt(r.item)} />
              <span className="rank">{i + 1}</span>
            </span>
            <b>{r.item.name}</b>
            <span>
              {plural(r.plays, 'play', 'plays')} · {fmtListen(r.seconds)}
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}

function TopGenres({ c, stats }: { c: Catalogue; stats: PeriodStats }) {
  const history = useHistory()
  const genres = useGenres()
  const list = periodGenres(c, history.plays, stats.period, genreResolver(genres.doc, c), 6)
  if (!list.length) return null
  const top = list[0]!.share || 1
  return (
    <section className="sn-st-card sn-st-genres-card">
      <div className="sn-st-sechead">
        <h2>Top genres</h2>
        <span className="sn-st-k">Share of time</span>
      </div>
      <div className="sn-st-genres">
        {list.map((g, i) => (
          <div key={g.name} className="sn-st-genre" title={fmtListen(g.seconds)}>
            <span className="n">{i + 1}</span>
            <b>{g.name}</b>
            <span className="bar">
              <i style={{ width: `${Math.max(2, (g.share / top) * 100)}%` }} />
            </span>
            <span className="p">{Math.max(1, Math.round(g.share * 100))}%</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function TopAlbums({ stats }: { stats: PeriodStats }) {
  const [all, setAll] = useState(false)
  const list = stats.topAlbums
  if (!list.length) return null
  return (
    <section className="sn-st-card has-glow sn-st-albums-card">
      <Glow fileId={list[0]!.item.cover} className="is-faint" />
      <div className="sn-st-sechead">
        <h2>Top albums</h2>
        <div className="sn-st-sechead-acts">
          <span className="sn-st-k">By plays</span>
          {list.length > 5 && <More all={all} n={Math.min(20, list.length)} onClick={() => setAll((v) => !v)} />}
        </div>
      </div>
      <div className="sn-st-albums">
        {list.slice(0, all ? 20 : 5).map((r, i) => (
          <a key={r.item.id} href={albumHref(r.item.id)} className="sn-st-album" onContextMenu={(e) => actions.menu({ kind: 'album', albumId: r.item.id }, e)}>
            <span className="n">{i + 1}</span>
            <Art fileId={r.item.cover} />
            <div>
              <b>{r.item.title}</b>
              <span>{r.item.artist}</span>
            </div>
            <span className="p">{plural(r.plays, 'play', 'plays')}</span>
          </a>
        ))}
      </div>
    </section>
  )
}

function TopSongs({ c, stats, label, phone }: { c: Catalogue; stats: PeriodStats; label: string; phone: boolean }) {
  const [all, setAll] = useState(false)
  const toast = useToast()
  const now = useNowPlaying()
  const list = stats.topTracks
  if (!list.length) return null
  const shown = list.slice(0, all ? 50 : 10)
  const ids = shown.map((r) => r.item.id)
  const context = { kind: 'library' as const, id: `stats-${periodKey(stats.period)}`, label: `Library · Top songs of ${label}` }
  return (
    <section className="sn-st-sec">
      <div className="sn-st-sechead">
        <h2>Top songs</h2>
        <div className="sn-st-sechead-acts">
          {list.length > 10 && <More all={all} n={Math.min(50, list.length)} onClick={() => setAll((v) => !v)} />}
          {!phone && (
            <Button variant="text" size="sm" icon="playlist_add" onClick={() => createPlaylist(toast, `Top songs of ${label}`, ids, false)}>
              Save as playlist
            </Button>
          )}
          <Button variant="primary" size="sm" icon="play_arrow" onClick={() => playList(ids, context)}>
            {phone ? 'Play' : `Play all ${ids.length}`}
          </Button>
        </div>
      </div>
      <ol className="sn-st-songs" style={{ gridTemplateRows: `repeat(${Math.ceil(shown.length / 2)}, auto)` }}>
        {shown.map((r, i) => (
          <li
            key={r.item.id}
            className="sn-st-song"
            onClick={() => playList(ids, context, { start: i })}
            onContextMenu={(e) => actions.menu({ kind: 'track', trackId: r.item.id }, e)}
          >
            <span className="n">{i + 1}</span>
            <Art fileId={c.albums[r.item.albumId]?.cover} hover="play" playing={now.id === r.item.id} />
            <div>
              <b>{r.item.title}</b>
              <span>{phone || !c.albums[r.item.albumId] ? r.item.artist : `${r.item.artist} · ${c.albums[r.item.albumId]!.title}`}</span>
            </div>
            <span className="p">
              <b>{r.plays}</b> {r.plays === 1 ? 'play' : 'plays'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/* ── The year month by month ──────────────────────── */

function MonthByMonth({ c, year, now, onPick }: { c: Catalogue; year: number; now: Date; onPick: (month: number) => void }) {
  const history = useHistory()
  const months = yearByMonth(c, history.plays, year)
  if (months.filter((m) => m.plays > 0).length < 2) return null
  return (
    <section className="sn-st-sec">
      <div className="sn-st-sechead">
        <h2>Month by month</h2>
        <span className="sn-st-k">Top artist and song</span>
      </div>
      <div className="sn-st-monthly">
        {months.map((m) => {
          const future = year === now.getFullYear() && m.month > now.getMonth()
          if (future || !m.plays)
            return (
              <div key={m.month} className="sn-st-mcell is-future">
                <span className="sn-st-k">{MONTHS[m.month]}</span>
                <span className="soon">{future ? 'Still to come' : 'No plays'}</span>
              </div>
            )
          return (
            <button key={m.month} type="button" className="sn-st-mcell" onClick={() => onPick(m.month)} aria-label={`${MONTHS[m.month]}: open that month`}>
              <Art fileId={m.topAlbum?.item.cover} />
              <div>
                <span className="sn-st-k">
                  {MONTHS[m.month]} · {hoursOf(m.seconds)} h
                </span>
                <b>{m.topArtist?.item.name}</b>
                <span>{m.topTrack?.item.title}</span>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
