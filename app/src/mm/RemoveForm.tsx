/** The question before something leaves the library. */
import { useMemo } from 'react'
import { actions } from '../actions/actions'
import { removeFromLibraryOp } from '../actions/ops'
import { useToast } from '../components/ui'
import { useLibrary } from '../state/library'
import { planRemoval, type RemoveTarget } from '../state/removal'
import { useSession } from '../state/session'
import { fmtBytes, plural } from '../state/views'
import { FormShell } from './Form'
import { Picture, sx } from './kit'

/**
 * "Remove from library" confirmation. Says what goes (songs · size, plus the album / artist when
 * nothing else is left of them) and where the files go (Drive trash, 30 days). Needs Drive.
 */
export function RemovePopup({ target }: { target: RemoveTarget }) {
  const toast = useToast()
  const { data } = useLibrary()
  const session = useSession()
  const online = session.status === 'signed-in' && navigator.onLine
  const plan = useMemo(() => (data ? planRemoval(data, target) : null), [data, target])

  let title = ''
  let sub = ''
  let coverId: string | null | undefined
  let round = false
  if (data && target.kind === 'album') {
    const a = data.albums[target.albumId]
    title = a?.title ?? ''
    sub = ['Album', a?.artist, a?.year].filter(Boolean).join(', ')
    coverId = a?.cover
  } else if (data && target.kind === 'artist') {
    const a = data.artists[target.artistId]
    title = a?.name ?? ''
    sub = `Artist, ${plural(plan?.albumIds.length ?? 0, 'album', 'albums')}`
    coverId = a?.image?.id
    round = true
  } else if (data && target.kind === 'track') {
    const t = data.tracks[target.trackIds[0]]
    title = target.trackIds.length === 1 ? (t?.title ?? '') : plural(target.trackIds.length, 'song', 'songs')
    sub = target.trackIds.length === 1 ? ['Song', t?.artist].filter(Boolean).join(', ') : 'Songs'
    coverId = t ? data.albums[t.albumId]?.cover : null
  }
  if (!data || !plan || !plan.trackIds.length) return null

  const alsoAlbums = target.kind === 'track' ? plan.albumIds.map((id) => data.albums[id]?.title).filter(Boolean) : []
  const alsoArtists = target.kind !== 'artist' ? plan.artistIds.map((id) => data.artists[id]?.name).filter(Boolean) : []
  const remove = () => {
    actions.closeDialog()
    void removeFromLibraryOp(toast, target)
  }
  return (
    <FormShell title="Remove from library" width={560} submit="Remove" danger onSubmit={remove} onClose={() => actions.closeDialog()} off={online ? null : 'Needs a connection to Drive'}>
      <div style={sx('display: flex; align-items: center; gap: 16px')}>
        <Picture pic={{ fileId: coverId, icon: round ? 'artist' : 'album' }} r={round ? '32px' : '16px'} style={{ width: 64, height: 64, flex: 'none' }} />
        <span style={{ minWidth: 0, lineHeight: 1.35 }}>
          <span className="mm-1" style={{ fontSize: 19 }}>
            {title}
          </span>
          <span className="mm-1" style={{ color: 'var(--q)', fontSize: 15 }}>
            {sub}
          </span>
        </span>
      </div>
      <p style={sx('margin: 18px 0 8px; font-size: 16px; line-height: 1.5')}>
        {plural(plan.trackIds.length, 'song', 'songs')} ({fmtBytes(plan.bytes)}) will leave your library on every device
        {alsoAlbums.length ? `, and ${alsoAlbums.length === 1 ? alsoAlbums[0] : plural(alsoAlbums.length, 'album', 'albums')} with ${alsoAlbums.length === 1 ? 'it' : 'them'}, because nothing else is left in it` : ''}.
        {alsoArtists.length ? ` ${alsoArtists.length === 1 ? alsoArtists[0] : plural(alsoArtists.length, 'artist', 'artists')} will leave your artists too.` : ''}
      </p>
      <p style={sx('margin: 0 0 8px; color: var(--q); font-size: 15px; line-height: 1.5')}>The files go to the Google Drive trash and stay there for 30 days. You can undo it right after, or upload them again later.</p>
    </FormShell>
  )
}
