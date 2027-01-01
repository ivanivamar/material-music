/**
 * Your DJ: the popup over the player (a sheet on the phone). Off: what it will play, large, with Play beside it, and in
 * its season the recap of the year on top.
 * On: the songs of the session (press one to go back to it) and, always at the bottom, what it plays and Stop.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../components/ui'
import { genreFamily, genreFit, typeCounts, type DjType } from '../dj/engine'
import { djLearned, djLibrary, djStore, useDj } from '../state/dj'
import { useDjView } from '../state/djUi'
import { useGenres } from '../state/genres'
import { useLibrary } from '../state/library'
import { nowPlayingStore } from '../state/nowPlaying'
import { isIntroId, playerStore, usePlayer } from '../state/player'
import { albumOf, trackOf } from '../state/previews'
import { useRecap } from '../state/recap'
import { shape } from './DaySky'
import { MIXED, toggleType } from './djPick'
import { H2, Panel, close, useResize } from './Panel'
import { DjLine } from './playing'
import { Chip, Ib, Range, Sw, Sym, Thumb, cx, sx } from './kit'

type DjPick = 'any' | Exclude<DjType, 'genre'>
type DjView = 'main' | 'set' | 'genres'
type Toast = ReturnType<typeof useToast>

const PICKS: [DjPick, string, string][] = [
  ['any', 'Anything', 'all_inclusive'],
  ['never', 'Never played', 'explore'],
  ['forgotten', 'Forgotten', 'history'],
  ['new', 'New', 'library_add'],
]
const RECAP_ICON = 'celebration'
const ICON = Object.fromEntries(PICKS.map(([k, , icon]) => [k, icon])) as Record<DjPick, string>
/** genres offered on the first page */
const TOP = 6

const listed = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : (a[0] ?? ''))
const songs = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'song' : 'songs'}`
/** the DJ's Forgotten: how long ago is long enough ("Six weeks ago"), which grows with the history */
const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']
const ago = (ms: number) => {
  const days = ms / 86_400_000
  return days < 61 ? `${WORDS[Math.floor(days / 7)]} weeks ago` : `${WORDS[Math.min(6, Math.floor(days / 30))]} months ago`
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const namesOf = (keys: string[]) => {
  const lib = djLibrary()
  return listed(keys.map((k) => lib?.genreByKey.get(k)?.name ?? k))
}

export async function startDj(pick: DjPick, toast: Toast) {
  const ok = await djStore.start(pick === 'any' ? {} : { type: pick })
  if (!ok) toast.show({ text: pick === 'any' ? 'The DJ needs some music in your library first' : 'Not enough songs for that yet' })
  return ok
}

/** The DJ's popup opens on its genres (from the search popup). */
let atGenres = false
export function openDjGenres() {
  nowPlayingStore.closePanel()
  atGenres = true
  // the search popup closes first, or its press would close this one
  window.setTimeout(() => nowPlayingStore.togglePanel('dj'), 0)
}

/** the genres chosen last on this device */
const LAST = 'material-music.dj-genres'
const lastGenres = (): string[] => {
  try {
    const a: unknown = JSON.parse(localStorage.getItem(LAST) ?? '[]')
    return Array.isArray(a) ? a.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

const Bars = () => (
  <span className="djb5" aria-hidden="true">
    <b />
    <b />
    <b />
    <b />
    <b />
  </span>
)

const SHAPE = shape(45, [12, 0.035])
/** The shape of the year's picture (TopPics.tsx), behind the DJ's bars. */
export const RecapShape = () => (
  <svg className="rcsh" viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">
    <path d={SHAPE} />
  </svg>
)

function RecapCard({ year, onClick }: { year: number; onClick: () => void }) {
  return (
    <button type="button" className="rccd" onClick={onClick}>
      <span className="rcm" aria-hidden="true">
        <RecapShape />
        <b />
        <b />
        <b />
        <b />
        <b />
      </span>
      <span>
        Your {year}
        <small>The songs you played most, and a few new ones</small>
      </span>
      <span className="rcgo">
        <Sym name="play_arrow-fill" size={30} />
      </span>
    </button>
  )
}

export function DjPanel() {
  const { run } = useDj()
  const view = useDjView()
  const recap = useRecap()
  const p = usePlayer()
  const toast = useToast()
  const { data } = useLibrary()
  const { doc } = useGenres()
  const live = view.on && !!run
  const picked = live && !run.mode.endless && run.mode.types.join() === 'genre' ? run.mode.genres : []
  const [at, setAt] = useState<DjView>(() => (atGenres ? 'genres' : 'main'))
  // the library as the DJ sees it: on a phone without internet, only what is downloaded
  const lib = useMemo(() => djLibrary(), [data, doc])
  const [sel, setSel] = useState<string[]>(() => (picked.length ? picked : atGenres ? lastGenres() : []).filter((k) => lib?.genreByKey.has(k)))
  const count = useMemo(() => {
    if (!lib || !sel.length) return 0
    const fam = new Set(genreFamily(lib, sel))
    return lib.tracks.filter((t) => genreFit(t, fam) > 0).length
  }, [lib, sel])
  useEffect(() => {
    atGenres = false
  }, [])
  const pick = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))

  const playGenres = async () => {
    if (live) {
      const same = picked.length === sel.length && picked.every((k) => sel.includes(k))
      if (!same) djStore.setGenres(sel)
      djStore.skip()
    } else if (!(await djStore.start({ type: 'genre', genres: sel }))) return toast.show({ text: 'Not enough songs for that yet' })
    try {
      localStorage.setItem(LAST, JSON.stringify(sel))
    } catch {
      // only a convenience
    }
    setAt('main')
  }

  if (at === 'set') return <Settings back={() => setAt('main')} />
  if (at === 'genres') return <Genres lib={lib} sel={sel} count={count} live={live} pick={pick} clear={() => setSel([])} play={() => void playGenres()} back={() => setAt('main')} />
  if (live) return <Session title={view.session?.title} year={recap?.year ?? null} picked={picked} set={() => setAt('set')} genres={() => setAt('genres')} talking={isIntroId(p.queue[p.index] ?? '')} />

  const counts = lib ? typeCounts(lib) : null
  const subs: Record<DjPick, string> = { any: 'Close to what you play', recap: '', never: songs(counts?.never ?? 0), forgotten: counts?.forgotten ? ago(lib!.forgottenMs) : 'None yet', new: songs(counts?.new ?? 0) }
  const all = lib?.genres ?? []
  const name = sel.length ? capital(namesOf(sel)) : 'Anything'
  return (
    <Panel label="Your DJ" origin="82%" className={cx('djp', recap && 'ssn')} before={LIGHT} head={<Ib label="DJ settings" icon="tune" onClick={() => setAt('set')} />}>
      <div className="djoff">
        {recap && <RecapCard year={recap.year} onClick={() => void startDj('recap', toast)} />}
        <button type="button" className={cx('djhero', sel.length > 0 && 'gn', name.length > 34 ? 'long' : name.length > 14 && 'mid')} disabled={sel.length > 0 && !count} onClick={() => void (sel.length ? playGenres() : startDj('any', toast))}>
          <Bars />
          <span>
            {name}
            <small>{sel.length ? songs(count) : subs.any}</small>
          </span>
          <span className="djhp">
            <Sym name="play_arrow-fill" size={36} />
          </span>
        </button>
        <div className="djc djs3" role="group" aria-label="Play">
          {PICKS.slice(1).map(([k, label, icon]) => (
            <button key={k} type="button" onClick={() => void startDj(k, toast)}>
              <Sym name={icon} size={26} />
              <span>{label}</span>
              <small>{subs[k]}</small>
            </button>
          ))}
        </div>
        {all.length > 0 && (
          <>
            <div className="djh djgh">
              <h3>Genres</h3>
              {sel.length > 0 && (
                <button type="button" className="djx" onClick={() => setSel([])}>
                  Clear
                </button>
              )}
              <button type="button" className="djx" onClick={() => setAt('genres')}>
                All genres
              </button>
            </div>
            <div className="dgc" role="group" aria-label="Genres">
              {all
                .filter((g, i) => i < TOP || sel.includes(g.key))
                .map((g) => (
                  <Chip key={g.key} aria-pressed={sel.includes(g.key)} onClick={() => pick(g.key)}>
                    {capital(g.name)}
                  </Chip>
                ))}
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}

const LIGHT = <span className="djl" aria-hidden="true" />
const BACK = { margin: '0 6px 0 -14px' }

function Session({ title, year, picked, set, genres, talking }: { title?: string; /** the recap of the year, while there is one */ year: number | null; picked: string[]; set: () => void; genres: () => void; talking: boolean }) {
  const { run, doc } = useDj()
  const p = usePlayer()
  const { data } = useLibrary()
  const [, tick] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(t)
  }, [])

  const here = p.queue[p.index] ?? ''
  // what it said last stays while it folds away
  const [said, setSaid] = useState(talking ? here : '')
  if (talking && said !== here) setSaid(here)

  // the songs that played: after going back to one, those after it stay
  const heard = new Set(run!.heard ?? p.queue.slice(0, p.index))
  const list = p.queue.map((id, index) => ({ id, index, t: !isIntroId(id) && (index === p.index || heard.has(id)) ? trackOf(data, id) : null })).filter((r) => r.t)
  const log = useRef<HTMLDivElement>(null)
  const toEnd = (b: HTMLDivElement) => (b.scrollTop = b.scrollHeight)
  useLayoutEffect(() => {
    if (log.current) toEnd(log.current)
  }, [list.length])
  useResize(log, (b) => p.index >= (list.at(-1)?.index ?? 0) && toEnd(b))

  const { mode, startedAt } = run!
  const now: DjPick | 'genres' = picked.length ? 'genres' : mode.endless || mode.types.length !== 1 || mode.types[0] === 'genre' ? 'any' : mode.types[0]
  const min = Math.floor((Date.now() - startedAt) / 60_000)
  const picks: typeof PICKS = year || now === 'recap' ? [['recap', year ? `Your ${year}` : 'Recap', RECAP_ICON], ...PICKS] : PICKS
  const why: Record<string, string> = Object.assign({}, ...run!.sessions.map((s) => s.why))
  return (
    <Panel
      label="Your DJ"
      origin="82%"
      className={cx('djp on', talking && p.playing && 'talk')}
      before={LIGHT}
      head={<Ib label="DJ settings" icon="tune" onClick={set} />}
      title={
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={sx('margin: 0; font-size: 22px; font-weight: 400')}>Your DJ</h2>
          <p style={sx('margin: 2px 0 0; color: var(--q); font-size: 15px')}>{[title, min ? `on for ${min} min` : 'just started'].filter(Boolean).join(', ')}</p>
        </div>
      }
    >
      <div className={cx('djsay', talking && 'tk')} aria-live="polite">
        <div className="djnow">
          <Bars />
          {said && <DjLine id={said} />}
        </div>
      </div>
      <div className="djlog" role="group" aria-label="Songs of this session" ref={log}>
        {list.map(({ id, index, t }) => {
          const cur = index === p.index
          const on = cur && p.playing
          return (
            <button type="button" className={cx('dsong', cur && 'cur')} key={id} aria-current={cur || undefined} aria-label={`${on ? 'Pause' : cur ? 'Play' : 'Go back to'} ${t!.title}`} onClick={() => playerStore.jump(index)}>
              <span className="dcv">
                <Thumb pic={{ fileId: albumOf(data, t!.albumId)?.cover }} />
                <i>
                  <Sym name={on ? 'pause-fill' : 'play_arrow-fill'} size={28} />
                </i>
              </span>
              <span style={{ minWidth: 0 }}>
                <span className="el">{t!.title}</span>
                <span className="el ss">{why[id] ? `${t!.artist}, ${why[id]}` : t!.artist}</span>
              </span>
            </button>
          )
        })}
        <div className="dsong dnx">
          <span className="orb">
            <Sym name="graphic_eq" size={20} />
          </span>
          <span>
            <span className="el">Next song</span>
            <span className="el ss">A surprise</span>
          </span>
        </div>
      </div>
      <div className="djc dj6" role="group" aria-label="Play">
        {picks.map(([k, label, icon]) => (
          <button
            key={k}
            type="button"
            className={k}
            aria-pressed={now === k}
            onClick={() => {
              if (k !== now) djStore.setMode(k === 'any' ? { types: [...doc.prefs.types], genres: [], endless: true } : { types: [k], genres: [], endless: false })
              djStore.skip()
            }}
          >
            <Sym name={icon} />
            <span>{label}</span>
          </button>
        ))}
        <button type="button" aria-pressed={now === 'genres'} onClick={genres}>
          <Sym name="genres" />
          <span className="el">{picked.length ? capital(namesOf(picked)) : 'Genres'}</span>
        </button>
      </div>
      <footer className="djf">
        <button type="button" className="djstop" onClick={() => (close(), djStore.stop())}>
          <Sym name="stop-fill" size={26} />
          Stop the DJ
        </button>
      </footer>
    </Panel>
  )
}

function Genres({ lib, sel, count, live, pick, clear, play, back }: { lib: ReturnType<typeof djLibrary>; sel: string[]; count: number; live: boolean; pick: (k: string) => void; clear: () => void; play: () => void; back: () => void }) {
  const [q, setQ] = useState('')
  const all = lib?.genres ?? []
  const f = q.trim().toLowerCase()
  const shown = f ? all.filter((g) => g.name.toLowerCase().includes(f)) : all
  return (
    <Panel
      label="Your DJ"
      origin="82%"
      className="djp"
      before={LIGHT}
      title={
        <>
          <Ib label="Back" icon="chevron_left" onClick={back} style={BACK} />
          <h2 style={H2}>Genres</h2>
        </>
      }
    >
      {all.length > 12 && (
        <label className="dgq">
          <Sym name="search" size={22} />
          <input aria-label="Find a genre" placeholder="Find a genre" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      )}
      <div className="dgc dga" role="group" aria-label="Genres">
        {shown.map((g) => (
          <Chip key={g.key} aria-pressed={sel.includes(g.key)} onClick={() => pick(g.key)}>
            {capital(g.name)}
            <small>{g.count.toLocaleString('en-US')}</small>
          </Chip>
        ))}
        {!shown.length && <p className="dgn">{all.length ? 'No genre with that name.' : 'None of your songs has a genre yet. The app looks them up by itself, so try again later.'}</p>}
      </div>
      <footer className="djf dgf">
        <p>
          {sel.length > 0 && <span>{capital(namesOf(sel))}</span>}
          <small>{sel.length ? songs(count) : 'Choose one or more'}</small>
        </p>
        {sel.length > 0 && (
          <>
            <Chip onClick={clear}>Clear</Chip>
            <Chip lead disabled={!count} onClick={play}>
              {live ? 'Play these' : 'Start'}
            </Chip>
          </>
        )}
      </footer>
    </Panel>
  )
}

function Settings({ back }: { back: () => void }) {
  const { doc } = useDj()
  const toast = useToast()
  const { voice, types } = doc.prefs
  const vol = Math.round(Math.max(0.1, Math.min(1, doc.prefs.voiceVolume)) * 100)
  const { more, less } = djLearned()
  const some = more.length + less.length > 0
  return (
    <Panel
      label="Your DJ"
      origin="82%"
      className="djp"
      before={LIGHT}
      title={
        <>
          <Ib label="Back" icon="chevron_left" onClick={back} style={BACK} />
          <h2 style={H2}>DJ settings</h2>
        </>
      }
    >
      <div className="djs">
        <div className="dst">
          <div className="dsw">
            <Sym name="graphic_eq" size={26} />
            <span>
              <span id="dj-talks">Talks between songs</span>
              <small>A few words now and then</small>
            </span>
            <Sw on={voice} by="dj-talks" onClick={() => djStore.setPref('voice', !voice)} />
          </div>
          {voice && (
            <div className="djv">
              <Sym name="volume_down" />
              <Range label="Voice volume" min={10} value={vol} onChange={(v) => djStore.setPref('voiceVolume', v / 100)} />
              <Sym name="volume_up" />
            </div>
          )}
        </div>
        <div className="djh">
          <h3>Anything can include</h3>
        </div>
        <div className="djc" role="group" aria-label="Anything can include">
          {MIXED.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={types.includes(k)} onClick={() => toggleType(k)}>
              <Sym name={ICON[k]} size={26} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="djh">
          <h3>What it has learned</h3>
          {some && (
            <button
              type="button"
              className="djx"
              onClick={() => {
                djStore.resetLearned()
                toast.show({ text: 'The DJ starts from zero' })
              }}
            >
              Forget it
            </button>
          )}
        </div>
        <div className="dst">
          {more.length > 0 && (
            <p className="djn">
              <Sym name="trending_up" />
              <span>
                <small>Plays more</small>
                {capital(listed(more))}
              </span>
            </p>
          )}
          {less.length > 0 && (
            <p className="djn">
              <Sym name="trending_down" />
              <span>
                <small>Plays less</small>
                {capital(listed(less))}
              </span>
            </p>
          )}
          {!some && (
            <p className="djn">
              <Sym name="school" />
              <span>
                Nothing yet
                <small>It learns from the sessions you finish and the ones you skip.</small>
              </span>
            </p>
          )}
        </div>
      </div>
    </Panel>
  )
}
