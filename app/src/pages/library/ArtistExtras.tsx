/** Artist page helpers from the New releases sweep: the artist's latest / next release, and Follow toggles. */
import { useMemo } from 'react'
import { useToast } from '../../components/ui'
import { useHistory } from '../../state/history'
import type { Catalogue } from '../../state/library'
import { releasesStore, useReleases } from '../../state/releases'
import { buildFeed, type FeedItem } from '../../state/releaseViews'

const DAY = 86_400_000

/** The artist's newest release (≤ 120 days) and next upcoming one, from the New Releases sweep. */
export function useArtistReleases(c: Catalogue, artistId: string): { latest: FeedItem | null; next: FeedItem | null } {
  const rs = useReleases()
  const history = useHistory()
  const feed = buildFeed(rs.doc, c, history.plays, rs.prefs)
  return useMemo(() => {
    const mine = feed.all.filter((it) => it.status !== 'gone' && it.owners.some((a) => a.id === artistId))
    const cut = Date.now() - 120 * DAY
    const latest = mine.filter((it) => !it.upcoming && it.day >= cut).sort((a, b) => b.day - a.day)[0] ?? null
    const next = mine.filter((it) => it.upcoming).sort((a, b) => a.day - b.day)[0] ?? null
    return { latest, next }
  }, [feed, artistId])
}

/** Follow / unfollow an artist from outside the library (their releases show up), or stop suggesting them. */
export function useFollowToggle() {
  const toast = useToast()
  return {
    follow(cand: { id: number; name: string }, titles: string[], on: boolean) {
      if (on) {
        releasesStore.follow(cand.id, { name: cand.name, dz: cand.id, titles })
        toast.show({ icon: 'check', text: `Following ${cand.name}`, meta: 'Their new releases will show up', action: { label: 'Undo', onClick: () => releasesStore.follow(cand.id, null) } })
      } else {
        releasesStore.follow(cand.id, null)
        toast.show({ icon: 'close', mutedIcon: true, text: `Stopped following ${cand.name}`, action: { label: 'Undo', onClick: () => releasesStore.follow(cand.id, { name: cand.name, dz: cand.id, titles }) } })
      }
    },
    mute(cand: { id: number; name: string }) {
      releasesStore.setDzMuted(cand.id, true)
      toast.show({ icon: 'close', mutedIcon: true, text: `Won’t suggest ${cand.name} again`, action: { label: 'Undo', onClick: () => releasesStore.setDzMuted(cand.id, false) } })
    },
  }
}
