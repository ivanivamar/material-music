/**
 * Downloads (DS DownloadsPage), the Android app only: there are no downloads on desktop.
 * Head with what's on the phone, the out-of-space alert, the storage bar (Material Music, other apps, free), Wi-Fi only
 * and download quality; In progress (cover, title, "Track 7 of 12 · 58% · 2.4 MB/s" or why it waits, a progress
 * bar, pause / resume and cancel) and On this device (tracks, quality pill, size, the download menu).
 */
import { useEffect, useRef, useState } from 'react'
import { Art, Button, Empty, IconButton, Segmented, StickyTitle, Toggle, useToast } from '../../components/ui'
import { Icon } from '../../design/icons'
import { albumOffline, downloadsStore, libraryBytes, qualityOf, useDownloadProgress, useDownloads, type AlbumPlan, type DownloadQuality, type DownloadsState } from '../../state/downloads'
import { useLibrary, type Catalogue } from '../../state/library'
import { fmtBytes, plural } from '../../state/views'
import { albumHref, go, libraryHref } from '../../shell/routes'
import { waitingReason } from '../library/DownloadButton'
import { actions } from '../../actions/actions'

const QUALITY: { value: DownloadQuality; label: string }[] = [
  { value: 'opus', label: 'Opus 160' },
  { value: 'flac', label: 'Original FLAC' },
]

export function Downloads() {
  const dl = useDownloads()
  const { data } = useLibrary()
  const toast = useToast()

  if (!dl.available) return <Empty icon="download" title="Downloads are on the phone" body="Open Material Music on your Android phone to keep music on it for when you’re offline." />
  if (!data) return null

  const rows = dl.plan.albums.map((ap) => ({ ap, off: albumOffline(dl, ap.albumId) }))
  const busy = rows.filter((r) => !r.off.complete)
  const done = rows.filter((r) => r.off.complete)
  const n = dl.native
  const hasAll = dl.prefs.pins.some((p) => p.kind === 'all')

  const setQuality = (q: DownloadQuality) => {
    if (q === dl.prefs.quality) return
    const before = dl.prefs.quality
    downloadsStore.setQuality(q)
    if (rows.length)
      toast.show({
        icon: 'download',
        text: q === 'flac' ? 'Downloads switch to the original FLAC.' : 'Downloads switch to Opus 160.',
        meta: 'Files are replaced as they arrive',
        action: { label: 'Undo', onClick: () => downloadsStore.setQuality(before) },
      })
  }
  const removeAll = () => {
    const before = dl.prefs
    downloadsStore.removeAll()
    toast.show({ icon: 'delete', text: 'Removed all downloads from this phone.', meta: n?.used ? `${fmtBytes(n.used)} freed` : undefined, action: { label: 'Undo', onClick: () => downloadsStore.restore(before) } })
  }
  const downloadAll = () => {
    const before = dl.prefs
    downloadsStore.pin('all', '*')
    toast.show({ icon: 'download', text: 'Downloading your whole library.', meta: `${fmtBytes(libraryBytes(data, dl.prefs))} · ${dl.prefs.wifiOnly ? 'Wi-Fi only' : 'Any network'}`, action: { label: 'Undo', onClick: () => downloadsStore.restore(before) } })
  }
  const meta = rows.length ? `${plural(rows.length, 'album', 'albums')} · ${fmtBytes(n?.used ?? 0)} on this phone` : 'Nothing stored offline'
  const alert = n?.error === 'storage' ? 'The phone is out of space. Free some up or remove downloads.' : n?.error === 'auth' ? 'Downloads need your Google sign-in. Open Material Music signed in to continue.' : n && n.failed.length > 0 ? `${plural(n.failed.length, 'file', 'files')} couldn’t be downloaded from Drive.` : null

  return (
    <div className="sn-dl-page">
      <StickyTitle title="Downloads" sub={meta} />
      <header className="sn-dl-head">
        <h1>Downloads</h1>
        <p>{meta}</p>
      </header>
      {alert && (
        <div className="sn-dl-alert" role="status">
          <Icon name="sd_card_alert" />
          <span>{alert}</span>
          {n && n.failed.length > 0 && (
            <Button variant="text" size="sm" onClick={() => downloadsStore.retryFailed()}>
              Retry
            </Button>
          )}
        </div>
      )}
      <StorageSummary s={dl} />
      <div className="sn-dl-settings">
        <div className="sn-dl-set-row">
          <Icon name="wifi" />
          <div className="txt">
            <div className="t">Wi-Fi only</div>
            <div className="s">Pause downloads on mobile data</div>
          </div>
          <Toggle checked={dl.prefs.wifiOnly} onChange={(v) => downloadsStore.setWifiOnly(v)} label="Wi-Fi only" />
        </div>
        <div className="sn-dl-set-row is-col">
          <div className="sn-dl-set-head">
            <Icon name="high_quality" />
            <div className="txt">
              <div className="t">Download quality</div>
              <div className="s">Opus is about a tenth of the size. FLAC keeps the original.</div>
            </div>
          </div>
          <Segmented label="Download quality" value={dl.prefs.quality} options={QUALITY} onChange={setQuality} full checks={false} />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="sn-dl-empty">
          <span className="sn-drop-tile">
            <Icon name="download" />
          </span>
          <h2>No music stored offline</h2>
          <p>Download an album, playlist, artist or song to play it without a connection.</p>
          <Button variant="primary" icon="library_music" onClick={() => go(libraryHref('albums'))}>
            Go to your library
          </Button>
          <Button variant="outlined" icon="download" onClick={downloadAll}>
            Everything · {fmtBytes(libraryBytes(data, dl.prefs))}
          </Button>
        </div>
      ) : (
        <>
          {busy.length > 0 && (
            <section className="sn-dl-section">
              <div className="sn-dl-section-head">
                <h2>In progress</h2>
                <span>{busy.length}</span>
              </div>
              {busy.map(({ ap }, i) => (
                <BusyRow key={ap.albumId} c={data} ap={ap} s={dl} first={i === 0} />
              ))}
            </section>
          )}
          {done.length > 0 && (
            <section className="sn-dl-section">
              <div className="sn-dl-section-head">
                <h2>On this device</h2>
                <span>{done.length}</span>
              </div>
              {done.map(({ ap, off }) => (
                <DoneRow key={ap.albumId} c={data} ap={ap} count={off.count} bytes={off.bytesDone} quality={qualityOf(dl.prefs, ap.albumId)} />
              ))}
            </section>
          )}
          <div className="sn-dl-foot">
            {!hasAll && (
              <Button variant="outlined" icon="download" onClick={downloadAll}>
                Download everything · {fmtBytes(libraryBytes(data, dl.prefs))}
              </Button>
            )}
            <Button variant="outlined" icon="delete" className="is-danger-text" onClick={removeAll}>
              Remove all downloads
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

function StorageSummary({ s }: { s: DownloadsState }) {
  const n = s.native
  if (!n || !n.total) return null
  const other = Math.max(0, n.total - n.free - n.used)
  const pct = (b: number) => `${(b / n.total) * 100}%`
  return (
    <div className="sn-storage">
      <div className="sn-storage-bar">
        <i className="is-mine" style={{ width: pct(n.used) }} />
        <i className="is-other" style={{ width: pct(other) }} />
      </div>
      <div className="sn-storage-legend">
        <span className="is-mine">
          <b />
          Material Music <em>{fmtBytes(n.used)}</em>
        </span>
        <span className="is-other">
          <b />
          Other apps <em>{fmtBytes(other)}</em>
        </span>
        <span className="is-free">
          <b />
          Free <em>{fmtBytes(n.free)}</em>
        </span>
      </div>
    </div>
  )
}

function rowName(c: Catalogue, ap: AlbumPlan): { title: string; sub: string } {
  const album = c.albums[ap.albumId]
  const only = ap.partial && ap.trackFiles.size === 1 ? c.tracks[[...ap.trackFiles.keys()][0]] : undefined
  if (only) return { title: only.title, sub: [only.artist, album?.title].filter(Boolean).join(' · ') }
  return { title: album?.title ?? ap.albumId, sub: album?.artist ?? '' }
}

function useRemove(c: Catalogue, ap: AlbumPlan, bytes: number) {
  const toast = useToast()
  return () => {
    const before = downloadsStore.get().prefs
    downloadsStore.removeAlbum(ap.albumId)
    toast.show({
      icon: 'x',
      mutedIcon: true,
      text: `Removed ${rowName(c, ap).title} from this phone.`,
      meta: bytes ? `${fmtBytes(bytes)} freed` : undefined,
      action: { label: 'Undo', onClick: () => downloadsStore.restore(before) },
    })
  }
}

function useSpeed(active: boolean, bytes: number): number | null {
  const last = useRef<{ t: number; b: number } | null>(null)
  const [speed, setSpeed] = useState<number | null>(null)
  useEffect(() => {
    if (!active) {
      last.current = null
      return
    }
    const now = performance.now()
    const prev = last.current
    if (!prev || bytes < prev.b) last.current = { t: now, b: bytes }
    else if (now - prev.t >= 1500) {
      const v = ((bytes - prev.b) / (now - prev.t)) * 1000
      setSpeed((s) => (s == null ? v : s * 0.5 + v * 0.5))
      last.current = { t: now, b: bytes }
    }
  }, [active, bytes])
  return active ? speed : null
}

function formatWait(why: string | null): string | null {
  if (!why) return null
  const u = why.toUpperCase()
  if (u.includes('WI-FI')) return 'Waiting for Wi-Fi'
  if (u.includes('PAUSED')) return 'Paused'
  if (u.includes('OFFLINE') || u.includes('CONNECTION')) return 'Waiting for connection'
  if (u.includes('SPACE') || u.includes('STORAGE')) return 'Out of storage space'
  return why.charAt(0).toUpperCase() + why.slice(1).toLowerCase()
}

function BusyRow({ c, ap, s, first }: { c: Catalogue; ap: AlbumPlan; s: DownloadsState; first: boolean }) {
  const album = c.albums[ap.albumId]
  const name = rowName(c, ap)
  const cur = useDownloadProgress()
  const off = albumOffline(s, ap.albumId)
  const remove = useRemove(c, ap, off.bytesDone)
  const mine = cur && ap.files.some((f) => f.id === cur.id) && !s.stored.has(cur.id) ? cur : null
  const bytes = off.bytesDone + (mine && [...ap.trackFiles.values()].includes(mine.id) ? mine.bytes : 0)
  const speed = useSpeed(!!mine, bytes)
  const ratio = off.bytes ? bytes / off.bytes : 0
  const why = formatWait(waitingReason(s))
  const paused = !!s.native?.paused

  let status: string
  if (mine && !why) {
    const parts = [`Track ${Math.min(off.count, off.done + 1)} of ${off.count}`, `${Math.floor(ratio * 100)}%`]
    if (speed && speed > 0) parts.push(`${(speed / 1e6).toFixed(1)} MB/s`)
    status = parts.join(' · ')
  } else status = why ? `${why}${ratio > 0 ? ` · ${Math.floor(ratio * 100)}%` : ''}` : first ? 'Starting' : 'Queued'

  return (
    <div className={`sn-dl-row ${mine && !why ? 'is-active' : why === 'Paused' ? 'is-paused' : why ? 'is-wifi' : 'is-queued'}`}>
      <Art fileId={album?.cover} />
      <div className="sn-dl-text">
        <span className="sn-track-title">{name.title}</span>
        <span className={`sn-dl-sub ${why && why !== 'Paused' ? 'is-warn' : ''}`}>{status}</span>
        <span className="sn-dl-bar">
          <i style={{ width: `${Math.round(ratio * 1000) / 10}%` }} />
        </span>
      </div>
      {first && <IconButton icon={paused ? 'play_arrow' : 'pause'} label={paused ? 'Resume downloads' : 'Pause downloads'} onClick={() => downloadsStore.setPaused(!paused)} />}
      <IconButton icon="close" label={`Cancel ${name.title}`} onClick={remove} />
    </div>
  )
}

function DoneRow({ c, ap, count, bytes, quality }: { c: Catalogue; ap: AlbumPlan; count: number; bytes: number; quality: DownloadQuality }) {
  const album = c.albums[ap.albumId]
  const name = rowName(c, ap)
  const first = c.tracks[[...ap.trackFiles.keys()][0]]
  const flac = quality === 'flac' || !first?.mobile?.id
  const label = flac ? `FLAC ${first?.flac?.bitDepth ?? 16}/${((first?.flac?.sampleRate ?? 44100) / 1000).toString().replace(/\.0$/, '')}` : 'Opus 160'
  const menu = (e: React.MouseEvent) => actions.menu({ kind: 'download', albumId: ap.albumId }, e)
  return (
    <div className="sn-dl-row is-done" tabIndex={0} onContextMenu={menu} onClick={(e) => !(e.target as HTMLElement).closest('button') && go(albumHref(ap.albumId))}>
      <Art fileId={album?.cover} />
      <div className="sn-dl-text">
        <span className="sn-track-title">{name.title}</span>
        <span className="sn-dl-sub">{name.sub}</span>
        <span className="sn-dl-meta">
          <Icon name="download_done" filled />
          {plural(count, 'track', 'tracks')}
          <span className={`sn-dl-q ${flac ? 'is-flac' : ''}`}>{label}</span>
          {fmtBytes(bytes)}
        </span>
      </div>
      <IconButton icon="more_vert" label={`More actions for ${name.title}`} more onClick={(e) => actions.menu({ kind: 'download', albumId: ap.albumId }, e.currentTarget)} />
    </div>
  )
}
