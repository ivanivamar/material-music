/** Home → New releases: Out now releases of the last 30 days from your artists, new ones first, and what is coming. */
import { useEffect, useMemo } from 'react'
import { useHistory } from '../../state/history'
import type { Catalogue } from '../../state/library'
import { useReleases } from '../../state/releases'
import { buildFeed, type FeedItem } from '../../state/releaseViews'
import { stopPreview } from '../../state/preview'

const DAY = 86_400_000
const MAX = 12

export interface HomeReleases {
  items: FeedItem[]
  upcoming: FeedItem[]
  fresh: number
}

export function useHomeReleases(c: Catalogue | null): HomeReleases {
  const rs = useReleases()
  const history = useHistory()
  const feed = c ? buildFeed(rs.doc, c, history.plays, rs.prefs) : null
  // a preview started here doesn't follow you off Home
  useEffect(() => () => stopPreview(), [])
  return useMemo(() => {
    if (!feed) return { items: [], upcoming: [], fresh: 0 }
    const cut = Date.now() - 30 * DAY
    const live = feed.all.filter((it) => it.status !== 'gone' && !it.muted)
    // complete in the library counts too here (isVisible hides those on the page)
    const out = live.filter((it) => !it.upcoming && it.day >= cut && (it.visible || it.status === 'lib'))
    out.sort((a, b) => Number(b.status === 'new') - Number(a.status === 'new') || b.day - a.day)
    const upcoming = live.filter((it) => it.upcoming && it.visible).sort((a, b) => a.day - b.day)
    return { items: out.slice(0, MAX), upcoming, fresh: out.filter((it) => it.status === 'new').length }
  }, [feed])
}

