/** The artist's upcoming shows, split by the home circle (Artist page → On tour). */
import { useMemo } from 'react'
import { useConcerts } from '../../state/concerts'
import { buildShows, isNear } from '../../state/concertViews'
import { useLibrary } from '../../state/library'
import { useReleases } from '../../state/releases'

/** The artist's upcoming shows, split by the home circle. */
export function useArtistShows(artistId: string) {
  const { data } = useLibrary()
  const st = useConcerts()
  const rel = useReleases()
  return useMemo(() => {
    if (!data) return null
    const b = buildShows(data, st, st.doc, rel.doc, Number.MAX_SAFE_INTEGER)
    const all = b.byArtist.get(artistId) ?? []
    const radius = st.doc.radius[0]
    const home = st.doc.home[0]
    const near = home ? all.filter((s) => isNear(s, radius)) : []
    const far = home ? all.filter((s) => !isNear(s, radius)) : all
    return { all, near, far, home, radius }
  }, [data, st, rel.doc, artistId])
}

