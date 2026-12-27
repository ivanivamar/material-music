/** Followed artists: everyone Releases looks at. Muted artists are checked but kept out of the page. */
import { useMemo, useRef, useState } from 'react'
import { useToast } from '../components/ui'
import type { Catalogue } from '../state/library'
import { releasesStore, dayOf, useReleases, type FollowedExt } from '../state/releases'
import { followedArtists, type FollowedRow } from '../state/releaseViews'
import { useIsPhone } from '../state/viewport'
import { byName } from '../state/views'
import { Ib, Picture, Sym, sx } from './kit'
import { artPic } from './pics'
import { Popup } from './Popup'
import { agoText } from './rows'

const DAY = 86_400_000

/** "Vindicate, yesterday" · "Next: Rust, in 34 days" */
function lineOf(r: FollowedRow): string {
  const out = r.dz != null ? '. Not in your library' : ''
  if (r.next) {
    const d = Math.round((dayOf(r.next.date) - new Date().setHours(0, 0, 0, 0)) / DAY)
    return `Next: ${r.next.t}, ${d <= 1 ? 'tomorrow' : `in ${d} days`}${out}`
  }
  if (r.last) return `${r.last.t}, ${agoText(dayOf(r.last.date)).replace(/^(Today|Yesterday)/, (x) => x.toLowerCase())}${out}`
  return r.note + out
}

export function Followed({ c, onClose }: { c: Catalogue; onClose: () => void }) {
  const { doc } = useReleases()
  const phone = useIsPhone()
  const toast = useToast()
  const [q, setQ] = useState('')
  // artists from outside the library leave the list when unfollowed; they stay in it while it is open
  const gone = useRef(new Map<string, { row: FollowedRow; f: FollowedExt }>())
  const [, bump] = useState(0)
  const rows = useMemo(() => followedArtists(c, doc), [c, doc])
  const has = new Set(rows.map((r) => r.artist.id))
  const all = [...rows, ...[...gone.current.values()].filter((x) => !has.has(x.row.artist.id)).map((x) => ({ ...x.row, unfollowed: true }))].sort((a, b) => byName(a.artist.name, b.artist.name))
  const f = q.trim().toLowerCase()
  const list = f ? all.filter((r) => r.artist.name.toLowerCase().includes(f)) : all
  const following = all.filter((r) => !r.unfollowed)
  const muted = following.filter((r) => r.muted).length
  const hide = doc.hideReissues[0]

  const setFollow = (r: FollowedRow, on: boolean) => {
    if (r.dz == null) return releasesStore.setFollowing(r.artist.id, on)
    const was = releasesStore.get().doc.follow[r.artist.id]?.[0] ?? gone.current.get(r.artist.id)?.f
    if (!was) return
    gone.current.set(r.artist.id, { row: { ...r, unfollowed: false }, f: was })
    releasesStore.follow(r.dz, on ? was : null)
    bump((n) => n + 1)
  }
  const follow = (r: FollowedRow) => {
    const on = r.unfollowed
    setFollow(r, on)
    toast.show({ text: `${on ? 'Following' : 'Unfollowed'} ${r.artist.name}`, action: { label: 'Undo', onClick: () => setFollow(r, !on) } })
  }
  const mute = (r: FollowedRow) => {
    releasesStore.setMuted(r.artist.id, !r.muted)
    toast.show({ text: `${r.artist.name} ${r.muted ? 'unmuted' : 'muted'}`, action: { label: 'Undo', onClick: () => releasesStore.setMuted(r.artist.id, r.muted) } })
  }

  return (
    <Popup label="Followed artists" onClose={onClose} style={{ zIndex: 4, top: 206, right: 'max(56px, calc(50% - 750px))', bottom: 'auto', width: 480, height: 'auto', maxHeight: 'min(720px, calc(100% - 340px))', transformOrigin: '80% 0' }}>
      <header style={sx('display: flex; align-items: center; padding: 14px 14px 0 26px')}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={sx('margin: 0; font-size: 22px; font-weight: 400')}>Followed artists</h2>
          <p role="status" style={sx('margin: 2px 0 0; color: var(--q); font-size: 15px')}>
            {following.length.toLocaleString('en-US')} {following.length === 1 ? 'artist' : 'artists'}
            {muted ? `, ${muted} muted` : ''}
          </p>
        </div>
        <Ib label="Close" icon="close" onClick={onClose} />
      </header>
      <label className="mm-find" style={{ margin: '14px 16px 0' }}>
        <Sym name="search" size={22} />
        <span className="vh">Filter by name</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name" autoComplete="off" />
      </label>
      <button type="button" className="nv" role="switch" aria-checked={hide} onClick={() => releasesStore.setHideReissues(!hide)} style={sx('flex: none; min-height: 52px; margin: 4px 16px; padding: 0 8px 0 16px; border-radius: 26px; font-size: 16px; text-align: left; display: flex; align-items: center; gap: 16px')}>
        <span style={{ flex: 1 }}>Hide reissues and deluxe editions</span>
        <span className="sw" aria-hidden="true">
          <i />
        </span>
      </button>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 16px 14px 24px' }}>
        {list.map((r) => {
          const u = r.unfollowed
          const m = r.muted && !u
          const pic = c.artists[r.artist.id] ? artPic(c, r.artist) : null
          const name = r.artist.name
          return (
            <div className="frow" key={r.artist.id}>
              <span style={sx('flex: 1; min-width: 0; display: flex; align-items: center; gap: 14px', { opacity: u || m ? 0.55 : 1 })}>
                {pic ? (
                  <Picture pic={{ ...pic, icon: 'artist' }} r="24px" style={{ width: 48, height: 48, flex: 'none' }} />
                ) : (
                  <span aria-hidden="true" style={sx('width: 48px; height: 48px; border-radius: 24px; background: var(--sel); display: grid; place-items: center; font-size: 19px; flex: none')}>
                    {[...name][0]}
                  </span>
                )}
                <span style={sx('min-width: 0; line-height: 1.3')}>
                  <span className="mm-1" style={{ fontSize: 16 }}>
                    {name}
                  </span>
                  <span className="mm-1" style={sx('color: var(--q); font-size: 14px')}>
                    {u ? 'Not followed' : m ? 'Muted, kept out of Releases' : lineOf(r)}
                  </span>
                </span>
              </span>
              {!u && <Ib label={`${m ? 'Unmute' : 'Mute'} ${name}`} icon={m ? 'notifications_off-fill' : 'notifications_off'} size={22} on={m} onClick={() => mute(r)} />}
              <button type="button" className="chip" onClick={() => follow(r)} aria-label={`${u ? 'Follow' : 'Unfollow'} ${name}`} aria-pressed={!u} style={sx('width: 100px; min-height: 44px; padding: 0; border-radius: 22px; justify-content: center; font-size: 15px; flex: none')}>
                {u ? 'Follow' : 'Following'}
              </button>
            </div>
          )
        })}
        {!list.length && <p style={{ margin: phone ? '20px 0 28px' : '20px 0', fontSize: 17 }}>No artist with that name.</p>}
      </div>
    </Popup>
  )
}
