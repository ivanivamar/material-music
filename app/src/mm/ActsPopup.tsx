/** Everyone who plays at a show: opened from its pictures. Artists of the library go to their page. */
import type { ReactNode } from 'react'
import { deezerArtistSearch } from '../lib/songArtists'
import { openExternal } from '../pages/releases/parts'
import { artistHref, go } from '../shell/routes'
import type { ShowArtist } from '../state/concerts'
import type { Catalogue } from '../state/library'
import { artistInfos, plural } from '../state/views'
import { FORM_AT, FormHead } from './Form'
import { Picture, Sym } from './kit'
import { Popup } from './Popup'
import { actPic } from './ShowForm'

export function ActsPopup({ c, acts, when, onClose }: { c: Catalogue; acts: ShowArtist[]; when: ReactNode; onClose: () => void }) {
  const infos = artistInfos(c)
  // the ones with a page first, each part in the order of the bill
  const mine = acts.filter((a) => a.id && c.artists[a.id])
  const others = acts.filter((a) => !mine.includes(a))
  return (
    <Popup label="Who’s playing" scrim className="dsheet" onClose={onClose} style={{ ...FORM_AT, width: 460 }}>
      <FormHead title="Who’s playing" onClose={onClose} />
      <p className="acw">{when}</p>
      <div className="acl">
        {[...mine, ...others].map((a, i) => {
          const own = i < mine.length
          const info = own ? infos.get(a.id!) : undefined
          const pic = actPic(c, a)
          return (
            <button
              key={a.id ?? a.name}
              type="button"
              data-first={i === 0 || undefined}
              onClick={() => {
                if (!own) return openExternal(deezerArtistSearch(a.name))
                onClose()
                go(artistHref(a.id!))
              }}
            >
              {pic ? <Picture pic={pic} r="26px" style={{ width: 52, height: 52, flex: 'none' }} /> : <b aria-hidden="true">{[...a.name][0]}</b>}
              <span>
                <span className="mm-1">{a.name}</span>
                <small className="mm-1">{own ? [info?.albums.length ? plural(info.albums.length, 'album', 'albums') : '', info ? plural(info.tracks, 'song', 'songs') : ''].filter(Boolean).join(', ') : 'Not in your library, look on Deezer'}</small>
              </span>
              <Sym name={own ? 'chevron_right' : 'open_in_new'} size={22} />
            </button>
          )
        })}
      </div>
    </Popup>
  )
}
