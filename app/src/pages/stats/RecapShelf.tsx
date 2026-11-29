/**
 * Home: the once-a-year recap shelf. A recap tile (the top album's artwork as a Glow behind the hours,
 * the top artist, top song and first play) and then the year's top albums.
 */
import { Glow } from '../../components/ui'
import { Shelf } from '../../components/ui'
import { Icon } from '../../design/icons'
import type { Catalogue } from '../../state/library'
import type { Play } from '../../state/history'
import { periodStats, recapYear, type PeriodStats } from '../../state/stats'
import { fmtN, plural } from '../../state/views'
import { go, statsHref } from '../../shell/routes'
import { AlbumCardHome, cardSize, useHomeSize } from '../home/cards'
import { ShareRecapButton } from './ShareRecap'

export function RecapShelf({ c, plays, now }: { c: Catalogue; plays: readonly Play[]; now: Date; playing?: string | null }) {
  // hooks first: the early returns below must not change how many hooks run between renders
  const size = useHomeSize()
  const year = recapYear(now)
  if (year == null) return null
  const stats = periodStats(c, plays, { year, month: null })
  if (!stats.plays) return null
  const done = year < now.getFullYear()
  const cs = cardSize(size)

  return (
    <Shelf
      title={`Your ${year} in music`}
      strap={done ? 'Your year, wrapped up' : 'The year so far'}
      action={
        <a className="sn-btn sn-btn--outlined" href={statsHref(String(year))}>
          Open recap
        </a>
      }
    >
      <RecapTile stats={stats} year={year} />
      {stats.topAlbums.slice(0, 10).map((r, i) => (
        <AlbumCardHome key={r.item.id} c={c} album={r.item} size={cs} subtitle={`#${i + 1} · ${r.item.artist} · ${plural(r.plays, 'play', 'plays')}`} />
      ))}
    </Shelf>
  )
}

function RecapTile({ stats, year }: { stats: PeriodStats; year: number }) {
  const topAlbum = stats.topAlbums[0]?.item
  const artist = stats.topArtists[0]
  const song = stats.topTracks[0]
  const first = stats.firstPlay
  const firstDate = first ? new Date(first.at * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''
  const open = () => go(statsHref(String(year)))
  const lines: [string, string, string?][] = [
    ...(artist ? [['Top artist', artist.item.name] as [string, string]] : []),
    ...(song ? [['Top song', song.item.title, plural(song.plays, 'play', 'plays')] as [string, string, string]] : []),
    ...(first ? [['First play', first.track.title, firstDate] as [string, string, string]] : []),
  ]
  return (
    <div className="sn-recap-tile has-glow" role="link" tabIndex={0} aria-label={`Open your ${year} recap`} onClick={open} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}>
      <Glow fileId={topAlbum?.cover} />
      <div className="sn-recap-tile-top">
        <span className="sn-st-k">Recap · {year}</span>
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <ShareRecapButton year={year} compact />
        </span>
      </div>
      <div className="sn-st-hours">
        <b>{fmtN(Math.round(stats.seconds / 3600))}</b>
        <div>
          <span className="t">hours of music</span>
          <span className="s">{plural(stats.plays, 'play', 'plays')}</span>
        </div>
      </div>
      <dl className="sn-recap-tile-lines">
        {lines.map(([k, v, dim]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              {v}
              {dim && <span className="sn-t-faint"> · {dim}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <span className="sn-recap-tile-open">
        Open recap <Icon name="chevron_right" />
      </span>
    </div>
  )
}
