/** An artist: what you play by them, their newest release and shows, their records, and what you don't have. */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePlayCounts } from '../components/list/listUtils'
import { useToast } from '../components/ui'
import { useNearViewport } from '../lib/covers'
import type { DzReleases } from '../lib/deezer'
import { useArtistShows } from '../pages/concerts/OnTour'
import { guest } from '../state/guest'
import { useArtistReleases, useFollowToggle } from '../pages/library/ArtistExtras'
import { playList, useContextState } from '../pages/library/playback'
import { canPreview, loadPreviews, openExternal, coverSrc as relCover, playRelease, useReleaseActions } from '../pages/releases/parts'
import { typeWord } from '../pages/releases/relText'
import { albumHref, go, libraryHref, releaseHref } from '../shell/routes'
import { dzReleases, dzTop, useArtistGaps, useLoad, useRelatedCands, type RelatedCand } from '../state/artistExtras'
import { kmLabel, type Show } from '../state/concertViews'
import { useOnline } from '../state/downloads'
import { artistGenresOf, useGenres } from '../state/genres'
import { useLibrary, type Album, type Artist as ArtistDoc, type Catalogue } from '../state/library'
import { playerStore } from '../state/player'
import { stopPreview } from '../state/preview'
import { radioStore } from '../state/radio'
import { isOwned, type FeedItem } from '../state/releaseViews'
import { isFollowing, releasesStore, useReleases } from '../state/releases'
import { useIsPhone } from '../state/viewport'
import { albumInfos, artistInfos, type ReleaseKind } from '../state/views'
import { Carousel } from './Carousel'
import { AlbumCards } from './Album'
import { Chip, Ib, Picture, Sym, sx, TextButton } from './kit'
import { usePageHead } from './pageHead'
import { BigCover, Blank, MoreButton, PlayRound, useCoverGlow } from './pageParts'
import { artPic } from './pics'
import { AlbumName, PreviewChip, SongRow, agoText, albumsN, lengthText, songsN, usePreviewOf } from './rows'

const TOP = 5
const H2 = sx('margin: 0; font-size: 28px; line-height: 1.2; font-weight: 450')
const Ell = ({ children, size, quiet }: { children: ReactNode; size: number; quiet?: boolean }) => (
  <span className="mm-1" style={{ display: 'block', fontSize: size, color: quiet ? 'var(--q)' : undefined }}>
    {children}
  </span>
)

export function ArtistPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const phone = useIsPhone()
  const info = data ? artistInfos(data).get(id) : undefined
  const a = info?.artist
  const ctx = useContextState('artist', id)
  const counts = usePlayCounts()
  const { doc: genreDoc } = useGenres()
  const rs = useReleases()
  const toast = useToast()
  const [all, setAll] = useState(false)
  const pic = data && a ? artPic(data, a) : {}
  const [ref, col] = useCoverGlow(pic)
  useEffect(() => () => stopPreview(), [])

  const tracks = useMemo(() => {
    if (!data || !info) return []
    return info.albums.flatMap((x) => albumInfos(data).get(x.id)?.tracks ?? []).sort((x, y) => (counts.get(y.id) ?? 0) - (counts.get(x.id) ?? 0))
  }, [data, info, counts])
  const ids = tracks.map((t) => t.id)
  const context = { kind: 'artist' as const, id, label: a?.name ?? '' }
  const shuffle = () => playList(ids, context, { shuffle: true })
  usePageHead(a ? { title: a.name, col, playing: ctx.playing, icon: ctx.active ? undefined : 'shuffle', onPlay: () => (ctx.active ? playerStore.toggle() : shuffle()) } : null)

  if (!data) return null
  if (!info || !a)
    return (
      <Blank title="This artist isn’t in your library" text="They may have been renamed or removed.">
        <Chip lead className={phone ? undefined : 'big'} onClick={() => go(libraryHref('artists'))}>
          Go to Library
        </Chip>
      </Blank>
    )

  const following = isFollowing(rs.doc, id)
  const follow = () => {
    releasesStore.setFollowing(id, !following)
    toast.show({ text: following ? `You won’t hear about new releases by ${a.name}` : `Following ${a.name}`, action: { label: 'Undo', onClick: () => releasesStore.setFollowing(id, following) } })
  }
  const genre = artistGenresOf(genreDoc, data, id).genres[0] ?? ''
  const facts = `${albumsN(info.albums.length)}, ${songsN(info.tracks)}, ${lengthText(info.seconds)} in your library`
  const played = tracks.some((t) => counts.get(t.id))
  const shown = all ? tracks : tracks.slice(0, TOP)
  const byKind = (...k: ReleaseKind[]) => info.albums.filter((x) => k.includes(albumInfos(data).get(x.id)?.kind ?? 'album'))
  const shelves: [string, Album[]][] = [
    ['Albums', byKind('album')],
    ['EPs and singles', byKind('ep', 'single')],
    ['Live', byKind('live')],
  ]

  const radio = (
    <Chip onClick={() => radioStore.start({ type: 'artist', id })} style={phone ? sx('white-space: nowrap; flex: none') : sx('white-space: nowrap; flex: none; min-height: 56px; border-radius: 28px')}>
      <Sym name="graphic_eq" size={22} />
      Radio
    </Chip>
  )
  const fol = (
    <Chip onClick={follow} aria-pressed={following} aria-label={`${following ? 'Unfollow' : 'Follow'} ${a.name}`} style={phone ? undefined : sx('min-height: 56px; border-radius: 28px')}>
      {following ? 'Following' : 'Follow'}
    </Chip>
  )
  const more = <MoreButton what="artist" target={{ kind: 'artist', artistId: id }} />
  const heading = played ? 'Most played here' : 'Songs'
  const allLabel = all ? 'Show less' : `Show all ${tracks.length.toLocaleString('en-US')}`
  const rows = shown.map((t, i) => {
    const n = counts.get(t.id) ?? 0
    const cur = ctx.active && ctx.currentId === t.id
    return (
      <SongRow
        key={t.id}
        kind="prow"
        n={i + 1}
        track={t}
        title={t.title}
        sub={<AlbumName album={data.albums[t.albumId]} />}
        phoneSub={n ? `${n.toLocaleString('en-US')} ${n === 1 ? 'play' : 'plays'}` : 'Not played'}
        pic={{ fileId: data.albums[t.albumId]?.cover }}
        cols={[n.toLocaleString('en-US')]}
        current={cur}
        playing={ctx.playing}
        onPlay={() => (cur ? playerStore.toggle() : playList(ids, context, { start: i }))}
        target={{ kind: 'track', trackId: t.id }}
      />
    )
  })

  if (phone)
    return (
      <div className="ppg pin">
        <BigCover pic={pic} col={col} round innerRef={ref} />
        <h1 className="ph1">{a.name}</h1>
        {genre && (
          <p className="pfx" style={{ color: 'var(--ink)' }}>
            {genre}
          </p>
        )}
        <p className="pfx" style={{ marginTop: 2 }}>
          {facts}
        </p>
        <div className="pac">
          <PlayRound on={false} icon="shuffle" fx="shuf" title={a.name} onClick={shuffle} />
          {radio}
          {fol}
          <span style={{ flex: 1 }} />
          {more}
        </div>
        {tracks.length > 0 && (
          <section className="psec">
            <div className="psh">
              <h2>{heading}</h2>
              {tracks.length > TOP && (
                <button type="button" className="plk" onClick={() => setAll(!all)}>
                  {allLabel}
                </button>
              )}
            </div>
            {rows}
          </section>
        )}
        <Latest c={data} id={id} />
        <Tour id={id} />
        {shelves.map(([l, list]) =>
          list.length ? (
            <section className="psec" key={l}>
              <div className="psh">
                <h2>{l}</h2>
              </div>
              <Carousel>
                {list.map((x) => (
                  <div key={x.id} style={{ width: 148 }}>
                    <AlbumCards c={data} albums={[x]} />
                  </div>
                ))}
              </Carousel>
            </section>
          ) : null,
        )}
        <Missing c={data} artist={a} />
        <Fans c={data} artist={a} />
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 24 }}>
      <div style={sx('position: relative; z-index: 3; display: flex; align-items: center; gap: 56px')}>
        <BigCover pic={pic} col={col} round innerRef={ref} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: '0 0 0 -4px', fontSize: a.name.length > 16 ? 72 : 96, lineHeight: 1.05, fontWeight: 400, letterSpacing: '-.035em', textWrap: 'balance' }}>{a.name}</h1>
          {genre && <p style={sx('margin: 14px 0 0; font-size: 20px')}>{genre}</p>}
          <p style={sx('margin: 4px 0 0; color: var(--q); font-size: 17px')}>{facts}</p>
          <div style={sx('display: flex; align-items: center; gap: 12px; margin-top: 26px')}>
            <Chip lead data-fx="shuf" onClick={shuffle} style={sx('min-height: 56px; padding: 0 28px 0 24px; border-radius: 28px; font-size: 17px')}>
              <Sym name="shuffle" />
              Shuffle
            </Chip>
            {radio}
            {fol}
            {more}
          </div>
        </div>
      </div>
      <div style={sx('display: grid; grid-template-columns: minmax(0, 1fr) 420px; gap: 72px; align-items: start; margin-top: 56px')}>
        <div>
          {tracks.length > 0 && (
            <section>
              <div style={sx('display: flex; align-items: baseline; margin-bottom: 12px')}>
                <h2 style={{ ...H2, flex: 1 }}>{heading}</h2>
                {tracks.length > TOP && (
                  <TextButton onClick={() => setAll(!all)} style={{ margin: '-8px -14px -8px 0' }}>
                    {allLabel}
                  </TextButton>
                )}
              </div>
              {rows}
            </section>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 48 }}>
          <Latest c={data} id={id} />
          <Tour id={id} />
        </div>
      </div>
      <div className="disco">
        {shelves.map(([l, list]) =>
          list.length ? (
            <section key={l}>
              <h2 style={{ ...H2, marginBottom: 24 }}>{l}</h2>
              <div style={list.length > 7 ? sx('display: grid; grid-template-columns: repeat(7, calc((100cqw - 144px) / 7)); gap: 32px 24px; align-items: start') : sx('display: grid; grid-auto-flow: column; grid-auto-columns: calc((100cqw - 144px) / 7); gap: 24px; align-items: start')}>
                <AlbumCards c={data} albums={list} />
              </div>
            </section>
          ) : null,
        )}
      </div>
      <Missing c={data} artist={a} />
      <Fans c={data} artist={a} />
    </div>
  )
}

/** On the phone every side section stands on its own, in the smaller size. */
const Side = ({ children, tour }: { children: ReactNode; tour?: boolean }) => {
  const phone = useIsPhone()
  const s = <section className={tour ? 's-tour' : undefined}>{children}</section>
  return phone ? <div className="psec pfix">{s}</div> : s
}

/* ── Latest release ─────────────────────────────────── */

function Latest({ c, id }: { c: Catalogue; id: string }) {
  const { latest, next } = useArtistReleases(c, id)
  const act = useReleaseActions()
  if (!latest && !next) return null
  const open = (it: FeedItem) => go(isOwned(it.status) && it.match?.albumId ? albumHref(it.match.albumId) : releaseHref(it.rel.id))
  const row = (it: FeedItem, sub: string, end: ReactNode) => {
    const own = isOwned(it.status) && it.match?.albumId ? c.albums[it.match.albumId]?.cover : null
    return (
      <div className="lrow">
        <button type="button" className="rmain" onClick={() => open(it)} aria-label={`${it.rel.t}, details`} style={{ padding: 0 }}>
          <Picture pic={own ? { fileId: own } : { src: relCover(it, 250), icon: 'album' }} r="16px" style={{ width: 72, height: 72, flex: 'none' }} />
          <span style={sx('min-width: 0; line-height: 1.35')}>
            <Ell size={17}>{it.rel.t}</Ell>
            <Ell size={15} quiet>
              {sub}
            </Ell>
          </span>
        </button>
        {end}
      </div>
    )
  }
  return (
    <Side>
      <h2 style={{ ...H2, marginBottom: 18 }}>Latest release</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 18 }}>
        {latest &&
          row(
            latest,
            `${typeWord(latest)}, ${agoText(latest.day)}`,
            isOwned(latest.status) || canPreview(latest) ? (
              <PreviewChip
                id={latest.rel.id}
                title={latest.rel.t}
                width={120}
                play={isOwned(latest.status) ? () => playRelease(latest) : undefined}
                load={() =>
                  loadPreviews(latest).then((dz) => {
                    const j = dz ? dz.tracks.findIndex((t) => t.p) : -1
                    return dz && j >= 0 ? { key: `${latest.rel.id}#${j}`, url: dz.tracks[j].p! } : null
                  })
                }
              />
            ) : null,
          )}
        {next &&
          row(
            next,
            `${typeWord(next)}, ${new Date(next.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`,
            <Chip data-fx="pop" onClick={() => act.remind(next)} aria-pressed={next.reminded} aria-label={`${next.reminded ? 'Reminder on' : 'Remind me'}, ${next.rel.t}`} style={sx('min-height: 44px; padding: 0 16px 0 12px; gap: 8px; border-radius: 22px; white-space: nowrap; flex: none')}>
              <Sym name={next.reminded ? 'notifications_active' : 'notifications'} size={22} />
              {next.reminded ? 'Reminder on' : 'Remind me'}
            </Chip>,
          )}
      </div>
    </Side>
  )
}

/* ── On tour ────────────────────────────────────────── */

const ENDED: Partial<Record<Show['status'], string>> = { soldout: 'Sold out', cancelled: 'Cancelled', postponed: 'Postponed' }

function Tour({ id }: { id: string }) {
  const s = useArtistShows(id)
  if (!s?.all.length) return null
  return (
    <Side tour>
      <h2 style={{ ...H2, marginBottom: 14 }}>On tour</h2>
      {[...s.near, ...s.far].slice(0, 4).map((x) => {
        const no = ENDED[x.status]
        return (
          <div key={x.key} style={sx('min-height: 68px; display: flex; align-items: center; gap: 18px')}>
            <span style={sx('width: 84px; font-size: 17px')}>{new Date(`${x.date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span>
            <span style={sx('flex: 1; min-width: 0; line-height: 1.35')}>
              <Ell size={17}>{x.venue}</Ell>
              <Ell size={15} quiet>
                {[x.city, x.km != null ? kmLabel(x.km) : null].filter(Boolean).join(', ')}
              </Ell>
            </span>
            {no ? (
              <span style={sx('color: var(--q); font-size: 15px')}>{no}</span>
            ) : (
              x.url && (
                <Chip onClick={() => openExternal(x.url!)} style={sx('min-height: 44px; border-radius: 22px')}>
                  Tickets
                </Chip>
              )
            )}
          </div>
        )
      })}
    </Side>
  )
}

/* ── From outside the library ───────────────────────── */

function Outside({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  const phone = useIsPhone()
  if (phone)
    return (
      <section className="psec">
        <div className="psh">
          <h2>{title}</h2>
        </div>
        <p className="psb">{sub}</p>
        {children}
      </section>
    )
  return (
    <section style={{ marginTop: 72 }}>
      <h2 style={H2}>{title}</h2>
      <p style={sx('margin: 6px 0 20px; color: var(--q); font-size: 16px')}>{sub}</p>
      {children}
    </section>
  )
}

function Missing({ c, artist }: { c: Catalogue; artist: ArtistDoc }) {
  const [ref, near] = useNearViewport<HTMLDivElement>()
  const online = useOnline()
  const phone = useIsPhone()
  const gaps = useArtistGaps(c, artist, near && online)
  const list = gaps.state === 'ok' ? gaps.value.filter((t) => t.p).slice(0, 8) : []
  return (
    <div ref={ref}>
      {list.length > 0 && (
        <Outside title="Not in your library" sub="Popular songs you don’t have, as 30-second previews">
          <div style={phone ? undefined : sx('display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 48px')}>
            {list.map((t) => (
              <MissRow key={t.id} id={`dz:${t.id}`} url={t.p!} title={t.t} cover={t.al.c} phone={phone} />
            ))}
          </div>
        </Outside>
      )}
    </div>
  )
}

function MissRow({ id, url, title, cover, phone }: { id: string; url: string; title: string; cover?: string | null; phone: boolean }) {
  const load = () => Promise.resolve({ key: id, url })
  const p = usePreviewOf(id, load)
  return (
    <div className="nrow">
      {cover ? (
        <Picture pic={{ src: cover }} r="12px" style={{ width: 48, height: 48, flex: 'none' }} />
      ) : (
        <span className="ndot" aria-hidden="true">
          <Sym name="music_note" size={22} />
        </span>
      )}
      <span className="mm-1" style={{ flex: 1, minWidth: 0, fontSize: 17 }}>
        {title}
      </span>
      {phone ? (
        <button type="button" className="pcr" onClick={p.press} aria-label={`${p.on ? 'Stop' : 'Preview'} ${title}`} aria-pressed={p.on}>
          <Sym name={p.on ? 'stop-fill' : 'play_arrow-fill'} />
        </button>
      ) : (
        <PreviewChip id={id} load={load} title={title} width={128} />
      )}
    </div>
  )
}

function Fans({ c, artist }: { c: Catalogue; artist: ArtistDoc }) {
  const [ref, near] = useNearViewport<HTMLDivElement>()
  const online = useOnline()
  const phone = useIsPhone()
  const { doc } = useReleases()
  const list = useRelatedCands(c, artist.id, doc, near && online, 6)
  return (
    <div ref={ref}>
      {online && !!list?.length && (
        <Outside title="Fans also like" sub="Artists who aren’t in your library">
          <div className={phone ? 'pfan' : undefined} style={phone ? undefined : sx('display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 48px')}>
            {list.map((x) => (
              <Fan key={x.id} cand={x} like={artist.name} />
            ))}
          </div>
        </Outside>
      )}
    </div>
  )
}

function Fan({ cand, like }: { cand: RelatedCand; like: string }) {
  const rel = useLoad<DzReleases>(`rel:${cand.id}`, () => dzReleases(cand.id))
  const top = useLoad(`top2:${cand.id}`, () => dzTop(cand.id, 5))
  const r = rel.state === 'ok' ? rel.value : null
  const songs = top.state === 'ok' ? top.value.tracks.filter((t) => t.p).slice(0, 2) : []
  const fol = useFollowToggle()
  return (
    <div>
      <div style={sx('display: flex; align-items: center; gap: 16px')}>
        <button type="button" className="fanb" onClick={() => guest.open({ id: cand.id, name: cand.name, picture: r?.picture })} aria-label={`${cand.name}, songs and albums`}>
        {r?.picture ? (
          <Picture pic={{ src: r.picture, icon: 'artist' }} r="36px" style={{ width: 72, height: 72, flex: 'none' }} />
        ) : (
          <span className="ndot" aria-hidden="true" style={sx('width: 72px; height: 72px; border-radius: 36px; font-size: 26px')}>
            {[...cand.name][0]}
          </span>
        )}
        <span style={sx('flex: 1; min-width: 0; line-height: 1.35')}>
          <Ell size={18}>{cand.name}</Ell>
          <Ell size={15} quiet>
            Like {like}
          </Ell>
        </span>
        </button>
        <Chip onClick={() => fol.follow(cand, r?.titles ?? [], !cand.followed)} aria-label={`${cand.followed ? 'Unfollow' : 'Follow'} ${cand.name}`} aria-pressed={cand.followed} style={sx('min-height: 44px; padding: 0 18px; border-radius: 22px')}>
          {cand.followed ? 'Following' : 'Follow'}
        </Chip>
        <Ib label={`Not interested in ${cand.name}`} icon="close" size={22} onClick={() => fol.mute(cand)} style={{ marginLeft: -8 }} />
      </div>
      <div style={sx('display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; margin-top: 10px')}>
        {songs.map((t) => (
          <Mini key={t.id} id={`dz:${t.id}`} url={t.p!} title={t.t} />
        ))}
      </div>
    </div>
  )
}

function Mini({ id, url, title }: { id: string; url: string; title: string }) {
  const p = usePreviewOf(id, () => Promise.resolve({ key: id, url }))
  return (
    <button type="button" className="mini" onClick={p.press} aria-label={`${p.on ? 'Stop' : 'Preview'} ${title}`}>
      <span className="mp">
        <Sym name={p.on ? 'stop-fill' : 'play_arrow-fill'} size={20} />
      </span>
      <span className="mm-1" style={{ flex: 1, minWidth: 0 }}>
        {title}
      </span>
    </button>
  )
}

