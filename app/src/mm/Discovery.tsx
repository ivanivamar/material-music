/** This week's 30-second previews of songs you don't have, and the wishlist of the ones you want. */
import { artistHref } from '../shell/routes'
import { guest } from '../state/guest'
import { useState } from 'react'
import { actions } from '../actions/actions'
import { useTrackGesture } from '../components/list/useTrackGesture'
import { useToast } from '../components/ui'
import { DISC_ID, discWeek, ensureDiscovery, isFollowed, isNotForMe, isWished, playDiscovery, useDiscovery, wishList, type DiscoveryMix } from '../state/discovery'
import type { Catalogue } from '../state/library'
import { playerStore, usePlayer } from '../state/player'
import { useReleases } from '../state/releases'
import { previewId, previewsStore, usePreviewsVersion, type PreviewInfo } from '../state/previews'
import { useIsPhone } from '../state/viewport'
import { Chip, Eq3, Ib, Pb, Sym, Thumb, cx, sx } from './kit'
import { MixHead, useMixHead } from './MixHead'
import { Blank, PlayRound, ShuffleChip } from './pageParts'
import { notForMe, toggleFollow, toggleWish } from './previewFeedback'
import { atText } from './rows'

type Filter = 'all' | 'gap' | 'new'

const why = (t: PreviewInfo) => (t.kind === 'gap' ? 'One of your artists' : t.because.length ? `Like ${t.because.join(' and ')}` : 'New to you')
const mondayText = (ms: number) => (ms - Date.now() < 86_400_000 ? atText(ms) : `on ${new Date(ms).toLocaleDateString('en-GB', { weekday: 'long' })} at 06:00`)

export function DiscoveryPage({ c, mix }: { c: Catalogue; mix: DiscoveryMix | null }) {
  const phone = useIsPhone()
  const toast = useToast()
  const p = usePlayer()
  const d = useDiscovery()
  usePreviewsVersion()
  useReleases() // who is followed, who isn't for you
  const [filter, setFilter] = useState<Filter>('all')
  const offline = !navigator.onLine
  const m: DiscoveryMix = mix ?? { id: DISC_ID, kind: 'disc', title: 'Discovery', sub: '', why: '', hue: 0, coverAlbums: [], trackIds: [], newCount: 0, week: discWeek(Date.now()), tracks: [] }
  const all = m.tracks.filter((t) => !isNotForMe(t.artistDz))
  const gaps = all.filter((t) => t.kind === 'gap').length
  const shown = filter === 'all' ? all : all.filter((t) => t.kind === filter)
  const wait = !mix || offline

  const current = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === DISC_ID
  const playing = current && p.playing
  const nowId = current ? p.queue[p.index] : null
  const start = async (opts: { shuffle?: boolean; startId?: string; only?: string[] } = {}) => {
    const only = opts.only ?? shown.map((t) => previewId(t.dz))
    if (!only.length || !(await playDiscovery(m, { ...opts, only }))) toast.show({ text: 'There’s nothing to play here right now' })
  }
  const play = () => (current ? playerStore.toggle() : void start())
  useMixHead(c, m, 'Discovery', playing, wait ? undefined : play)
  const press = (t: PreviewInfo) => {
    const id = previewId(t.dz)
    if (nowId === id) return playerStore.toggle()
    if (shown.some((x) => x.dz === t.dz)) return void start({ startId: id })
    // a wished song from another week plays alone
    if (!previewsStore.get(id)) previewsStore.put([t])
    void start({ only: [id] })
  }
  const row = (t: PreviewInfo, i: number, wish?: boolean) => <Row key={t.dz} t={t} n={i + 1} wish={wish} current={nowId === previewId(t.dz)} playing={playing} onPlay={() => press(t)} />
  const wishes: PreviewInfo[] = wishList().map((w) => previewsStore.get(previewId(w.dz)) ?? { ...w, url: null, urlAt: 0 })

  const [wh, wp] = offline
    ? ['Discovery needs the internet', 'The previews play from the web. The rest of your mixes work offline.']
    : d.error && !d.building
      ? ['Couldn’t put Discovery together', 'Something went wrong while looking for songs. Try again in a while.']
      : ['Finding this week’s music', 'This takes a few seconds.']
  const again = !offline && !!d.error && !d.building
  return (
    <MixHead
      m={m}
      c={c}
      title="Discovery"
      why="Songs you don’t have, picked from what you play."
      facts={wait ? '' : `${all.length} ${all.length === 1 ? 'preview' : 'previews'}, ${Math.round(all.length / 2)} min, new songs ${mondayText(m.week.next)}`}
      buttons={
        !wait && (
          <>
            <PlayRound on={playing} title="Discovery" onClick={play} />
            <ShuffleChip onClick={() => void start({ shuffle: true })} />
          </>
        )
      }
    >
      {wait ? (
        phone ? (
          <Blank title={wh} text={wp}>
            {again && (
              <Chip lead onClick={() => void ensureDiscovery()}>
                Try again
              </Chip>
            )}
          </Blank>
        ) : (
          <div style={sx('padding: 88px 0; text-align: center')} role="status">
            <p style={{ margin: 0, fontSize: 28 }}>{wh}</p>
            <p style={sx('margin: 10px 0 24px; color: var(--q); font-size: 18px')}>{wp}</p>
            {again && (
              <Chip className="big" onClick={() => void ensureDiscovery()}>
                Try again
              </Chip>
            )}
          </div>
        )
      ) : (
        <>
          <div className={phone ? 'pfl flt' : 'mfl flt'} role="group" aria-label="Filters" style={phone ? { marginTop: 14 } : undefined}>
            {(
              [
                ['all', 'All', all.length],
                ['gap', 'From your artists', gaps],
                ['new', 'New artists', all.length - gaps],
              ] as [Filter, string, number][]
            ).map(([id, l, n]) => (
              <Chip key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}>
                {l}
                <span style={{ opacity: 0.7 }}>{n}</span>
              </Chip>
            ))}
          </div>
          <div style={{ marginTop: phone ? 18 : 14 }}>{shown.map((t, i) => row(t, i))}</div>
          {wishes.length > 0 &&
            (phone ? (
              <section className="psec">
                <div className="psh">
                  <h2>Wishlist</h2>
                </div>
                <p className="psb">{WISH}</p>
                {wishes.map((t, i) => row(t, i, true))}
              </section>
            ) : (
              <section style={{ marginTop: 60 }}>
                <h2 style={sx('margin: 0; font-size: 28px; font-weight: 400')}>Wishlist</h2>
                <p style={sx('margin: 6px 0 16px; color: var(--q); font-size: 17px')}>{WISH}</p>
                {wishes.map((t, i) => row(t, i, true))}
              </section>
            ))}
        </>
      )}
    </MixHead>
  )
}
const WISH = 'Songs to get. They leave by themselves once they’re in your library.'

function Row({ t, n, wish, current, playing, onPlay }: { t: PreviewInfo; n: number; wish?: boolean; current: boolean; playing: boolean; onPlay: () => void }) {
  const phone = useIsPhone()
  const toast = useToast()
  const now = current && playing
  const isNew = t.kind === 'new'
  const wanted = isWished(t.dz)
  const target = { kind: 'preview' as const, dz: t.dz }
  const g = useTrackGesture({ enabled: isNew && !wish, exclude: '.pb', onHold: () => actions.menu(target) })
  const wantText = `${wanted ? 'Remove from your wishlist, ' : 'Want it, '}${t.title}`
  const wantIcon = wanted ? 'bookmark_added-fill' : 'bookmark_add'
  const removeText = `Remove ${t.title} from your wishlist`
  const go = <button type="button" className="sgo" onClick={onPlay} aria-label={`Preview ${t.title}`} />

  if (phone)
    return (
      <div className={cx('srow psr', current && 'cur')} onPointerDown={g.down} onPointerMove={g.move} onPointerUp={g.end} onPointerCancel={g.end} onClickCapture={g.clickCapture} onContextMenu={(e) => e.preventDefault()}>
        {go}
        {t.cover ? (
          <span className="pcv">
            <Thumb pic={{ src: t.cover }} />
            {now && (
              <i>
                <Eq3 />
              </i>
            )}
          </span>
        ) : (
          <span className="pcv ndot">{now ? <Eq3 /> : <Sym name="music_note" size={22} />}</span>
        )}
        <span className="ptx">
          <span className="el st">{t.title}</span>
          <span className="el ss">
            {t.artist}
            {!wish && `, ${isNew ? why(t).charAt(0).toLowerCase() + why(t).slice(1) : 'one of yours'}`}
          </span>
        </span>
        {wish ? (
          <Pb label={removeText} icon="close" size={22} onClick={() => toggleWish(toast, t)} />
        ) : (
          <>
            <Pb label={wantText} icon={wantIcon} fx="pop" on={wanted} onClick={() => toggleWish(toast, t)} style={{ color: wanted ? 'var(--blue)' : 'inherit' }} />
            {isNew ? <Pb label={`More for ${t.title}`} icon="more_vert" size={22} onClick={(e) => actions.menu(target, e.currentTarget)} /> : <span style={{ width: 40, flex: 'none' }} />}
          </>
        )}
      </div>
    )
  const following = isFollowed(t.artistDz)
  return (
    <div className={cx('srow mdr', wish && 'mwr', current && 'cur')} onContextMenu={(e) => (e.preventDefault(), isNew && !wish && actions.menu(target, e))}>
      {go}
      <span className="sn">
        {now ? (
          <Eq3 />
        ) : (
          <>
            <span className="num">{n}</span>
            <span className="tri">
              <Sym name="play_arrow-fill" size={22} />
            </span>
          </>
        )}
      </span>
      {t.cover ? (
        <Thumb pic={{ src: t.cover }} style={sx('width: 48px; height: 48px; border-radius: 12px; object-fit: cover')} />
      ) : (
        <span className="ndot">
          <Sym name="music_note" size={22} />
        </span>
      )}
      <span style={sx('min-width: 0; line-height: 1.3')}>
        <span className="mm-1 st" style={{ fontSize: 17 }}>
          {t.title}
        </span>
        <span className="mm-1" style={sx('color: var(--q); font-size: 15px')}>
          {t.libArtistId ? (
            <a href={artistHref(t.libArtistId)} className="rlk" draggable={false}>
              {t.artist}
            </a>
          ) : (
            <button type="button" className="rlk" onClick={() => guest.open({ id: t.artistDz, name: t.artist })}>
              {t.artist}
            </button>
          )}
        </span>
      </span>
      <span className="mm-1 rq">{why(t)}</span>
      {wish ? (
        <span className="mz">
          <Ib label={removeText} title="Remove from your wishlist" icon="close" size={22} fx={null} onClick={() => toggleWish(toast, t)} />
        </span>
      ) : (
        <>
          <span className="mz">
            <Chip className="mwt" data-fx="pop" onClick={() => toggleWish(toast, t)} aria-pressed={wanted} aria-label={wantText}>
              <Sym name={wantIcon} size={22} />
              {wanted ? 'Wanted' : 'Want it'}
            </Chip>
          </span>
          <span className="mz">
            {isNew && (
              <Chip className="mwt" onClick={() => toggleFollow(toast, t)} aria-pressed={following} aria-label={`${following ? 'Unfollow' : 'Follow'} ${t.artist}`}>
                {following ? 'Following' : 'Follow'}
              </Chip>
            )}
          </span>
          <span className="mz">{isNew && <Ib label={`Not for me, ${t.artist}`} title="Not for me" icon="thumb_down" size={22} fx={null} onClick={() => notForMe(toast, t)} />}</span>
          <span className="rq" style={{ textAlign: 'right' }}>
            0:30
          </span>
        </>
      )}
    </div>
  )
}
