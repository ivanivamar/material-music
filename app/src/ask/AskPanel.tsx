/**
 * Ask Sonnar (DS AskPanel / AskSheet): a chat about your own music, and the DJ's booth.
 * Desktop: the popup over the page from the spark in the player bar. Phone: a bottom sheet.
 *   start       What do you feel like?, the DJ card, library-based suggestions and the input
 *   thinking    your message and a thinking line
 *   chat        the answer; a queue answer shows a result card (cover, name, up to 9 songs, length; the songs
 *               stay hidden; Play now, Play next, Save as playlist), follow-ups and thumbs
 *   dj          On air strip (where it started, how long, voice, settings, Stop); the DJ's lines, what played,
 *               the current song, your requests and its answers, then "Next song: a surprise"; steer chips
 *   djsettings  talks between songs and voice volume, where it picks from, mobile data (phone), what it has
 *               learned with Forget it, Stop the DJ
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Art, Button, Chip, Eq, IconButton, Sheet, Slider, Toggle, useToast } from '../components/ui'
import { Icon, type IconName } from '../design/icons'
import { CoverMosaic } from '../pages/playlists/PlaylistCover'
import { createPlaylist, queueTracks } from '../actions/ops'
import { useLibrary } from '../state/library'
import { playerStore, usePlayer, isIntroId } from '../state/player'
import { djLearned, djLibrary, djStore, sessionIdOf, useDj } from '../state/dj'
import { useDjView } from '../state/djUi'
import { useGenres } from '../state/genres'
import { useHistory } from '../state/history'
import { useLikedIndex } from '../state/likes'
import { DJ_TYPES, seeded, type DjType } from '../dj/engine'
import { isNative } from '../native/bridge'
import { fmtLength } from '../state/views'
import { askStore, useAsk } from './askStore'
import type { AskCard, AskMsg } from './answer'
import { suggestions } from './mix'

const FROM: [string, DjType | null][] = [
  ['Anything', null],
  ['Never played', 'never'],
  ['Forgotten', 'forgotten'],
  ['New this month', 'new'],
]
const TYPE_LABEL: Record<DjType, string> = { genre: 'Genres', never: 'Never played', forgotten: 'Forgotten', new: 'New this month' }

function Spark() {
  return (
    <span className="sn-ask-spark" aria-hidden>
      <Icon name="auto_awesome" filled />
    </span>
  )
}

function ResultCard({ card }: { card: AskCard }) {
  const toast = useToast()
  const [saved, setSaved] = useState(false)
  const phone = window.matchMedia('(max-width: 767px)').matches
  const { data } = useLibrary()
  // the covers come from the library as it is now (a card made before it loaded, or kept from earlier, may have none)
  const covers = data ? [...new Set(card.ids.map((id) => data.albums[data.tracks[id]?.albumId ?? '']?.cover).filter((x): x is string => !!x))].slice(0, 4) : card.covers
  return (
    <div className="sn-ask-result">
      <div className="sn-ask-result-head">
        {/* the queue's first covers as a mosaic (2+ albums), one cover for one album, the mix art when none */}
        {covers.length > 1 ? <CoverMosaic covers={covers} /> : covers.length === 1 ? <Art fileId={covers[0]} /> : <Art mix={{ hue: 290, icon: 'queue_music' }} />}
        <div>
          <span className="sn-ask-k">Queue</span>
          <b>{card.title}</b>
          <span>
            {card.ids.length} songs · about {fmtLength(card.seconds)}
          </span>
        </div>
      </div>
      <div className="sn-ask-result-acts">
        <Button variant="primary" size="sm" icon="play_arrow" onClick={() => playerStore.playQueue(card.ids, 0, { kind: 'queue', label: card.title })}>
          Play now
        </Button>
        <Button variant="outlined" size="sm" icon="queue_play_next" onClick={() => queueTracks(toast, card.ids, true)}>
          {phone ? 'Next' : 'Play next'}
        </Button>
        <IconButton
          icon={saved ? 'check' : 'playlist_add'}
          label={saved ? 'Saved as a playlist' : 'Save as playlist'}
          size="sm"
          pressed={saved}
          onClick={() => {
            if (saved) return
            createPlaylist(toast, card.title, card.ids, false)
            setSaved(true)
          }}
        />
      </div>
    </div>
  )
}

function BotMsg({ m, last }: { m: AskMsg; last: boolean }) {
  const [rated, setRated] = useState<'up' | 'down' | null>(null)
  return (
    <div className="sn-ask-bot">
      <Spark />
      <div className="sn-ask-bot-body">
        <p>{m.text}</p>
        {m.recipeLabels && (
          <div className="sn-ask-recipe">
            <span className="sn-ask-k">Mix recipe</span>
            <div className="sn-ask-follow">
              {m.recipeLabels.length ? m.recipeLabels.map((label) => last ? (
                <button key={`${label.kind}-${label.value ?? ''}`} type="button" className="sn-ask-chip is-small" aria-label={`Remove ${label.text} from mix`} onClick={() => askStore.removeConstraint(label)}>
                  {label.text} ×
                </button>
              ) : <span key={`${label.kind}-${label.value ?? ''}`} className="sn-ask-chip is-small">{label.text}</span>) : <span>Any songs in your library</span>}
            </div>
            {last && m.recipeLabels.length > 0 && <span>Tap a constraint to remove it.</span>}
          </div>
        )}
        {m.card && <ResultCard card={m.card} />}
        {last && (m.follow?.length || m.card) && (
          <div className="sn-ask-follow">
            {m.follow?.map((s) => (
              <button key={s} type="button" className="sn-ask-chip is-small" onClick={() => askStore.ask(s)}>
                {s}
              </button>
            ))}
            {m.card && (
              <button type="button" className="sn-ask-chip is-small is-dj" onClick={() => void askStore.startDj()}>
                <Icon name="radio" />
                Keep going with the DJ
              </button>
            )}
          </div>
        )}
        <div className="sn-ask-rate">
          <IconButton icon="thumb_up" label="Good answer" size="sm" bare={rated !== 'up'} pressed={rated === 'up'} onClick={() => setRated('up')} />
          <IconButton icon="thumb_down" label="Bad answer" size="sm" bare={rated !== 'down'} pressed={rated === 'down'} onClick={() => setRated('down')} />
          <IconButton icon="content_copy" label="Copy" size="sm" bare onClick={() => void navigator.clipboard?.writeText(m.text)} />
        </div>
      </div>
    </div>
  )
}

function DjCard() {
  const dj = useDjView()
  const run = useDj().run
  const [from, setFrom] = useState(0)
  if (dj.on && run)
    return (
      <button type="button" className="sn-ask-dj is-on" onClick={() => askStore.setMode('dj')}>
        <span className="ic">
          <Eq />
        </span>
        <span className="tx">
          <b>Your DJ is on air</b>
          <span>{dj.session?.title ?? 'On air'} · talk to it any time</span>
        </span>
        <span className="go">
          Open
          <Icon name="chevron_right" />
        </span>
      </button>
    )
  const type = FROM[from][1]
  return (
    <div className="sn-ask-dj is-off">
      <div className="sn-ask-dj-top">
        <span className="ic">
          <Icon name="radio" />
        </span>
        <span className="tx">
          <b>Your DJ</b>
          <span>Plays your library without end and talks now and then. Talk back to steer it.</span>
        </span>
        <Button variant="primary" size="sm" icon="play_arrow" onClick={() => void askStore.startDj(type ? { type } : {})}>
          Start
        </Button>
      </div>
      <div className="sn-ask-dj-from">
        <span>Start from</span>
        {FROM.map(([label], i) => (
          <button key={label} type="button" className={`sn-ask-from ${i === from ? 'is-on' : ''}`} aria-pressed={i === from} onClick={() => setFrom(i)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The booth: what the DJ said, what it played, your requests and its answers. Never what comes next. */
function Booth() {
  const p = usePlayer()
  const run = useDj().run
  const { data } = useLibrary()
  const { djTalk } = useAsk()
  const voice = useDj().doc.prefs.voice
  if (!run || !data) return null
  const sessions = new Map(run.sessions.map((s) => [s.id, s]))
  const upTo = p.queue.slice(0, p.index + 1)
  const items = upTo.slice(-24).map((id, i, arr) => {
    const now = i === arr.length - 1
    if (isIntroId(id)) {
      const s = sessions.get(sessionIdOf(id))
      if (!s) return null
      return (
        <div key={`i${i}`} className="sn-ask-bot sn-ask-djline">
          <span className="sn-ask-djav">
            <Icon name="radio" />
          </span>
          <div className="sn-ask-bot-body">
            <p>{s.line}</p>
            <span className="sn-ask-said">
              <Icon name={voice ? 'graphic_eq' : 'notes'} />
              {voice ? 'Said aloud' : 'Shown as text'}
            </span>
          </div>
        </div>
      )
    }
    const t = data.tracks[id]
    if (!t) return null
    return (
      <div key={`s${i}`} className={`sn-ask-played ${now ? 'is-now' : ''}`}>
        <Art fileId={data.albums[t.albumId]?.cover} />
        <div>
          <b>{t.title}</b>
          <span>{t.artist}</span>
        </div>
        <span className="st">
          {now ? (
            <>
              <Eq playing={p.playing} />
              Now
            </>
          ) : (
            'Played'
          )}
        </span>
      </div>
    )
  })
  return (
    <div className="sn-ask-booth">
      {items}
      {djTalk.map((m) =>
        m.from === 'you' ? (
          <div key={m.id} className="sn-ask-me">
            {m.text}
          </div>
        ) : (
          <div key={m.id} className="sn-ask-bot sn-ask-djline">
            <span className="sn-ask-djav">
              <Icon name="radio" />
            </span>
            <div className="sn-ask-bot-body">
              <p>{m.text}</p>
            </div>
          </div>
        ),
      )}
      <div className="sn-ask-next">
        <Icon name="help" />
        <span>Next song: a surprise</span>
      </div>
    </div>
  )
}

function DjSettings({ phone }: { phone?: boolean }) {
  const { doc, run } = useDj()
  const prefs = doc.prefs
  const learned = djLearned()
  const types = prefs.types
  const toggleType = (t: DjType) => {
    const next = types.includes(t) ? types.filter((x) => x !== t) : [...types, t]
    if (!next.length) return
    djStore.setPref('types', DJ_TYPES.filter((x) => next.includes(x)))
    if (run) djStore.setTypes(next)
  }
  return (
    <div className="sn-ask-djset">
      <section>
        <div className="sn-djp-row">
          <div>
            <span>Talks between songs</span>
            <i>{prefs.voice ? 'Short spoken lines now and then' : 'Shown as text in the chat instead'}</i>
          </div>
          <Toggle label="Talks between songs" checked={prefs.voice} onChange={(v) => djStore.setPref('voice', v)} />
        </div>
        <div className={`sn-djp-vol ${prefs.voice ? '' : 'is-off'}`}>
          <Icon name="record_voice_over" />
          <Slider label="Voice volume" round value={prefs.voiceVolume} onChange={(v) => djStore.setPref('voiceVolume', v)} />
          <span>{Math.round(prefs.voiceVolume * 100)}</span>
        </div>
      </section>
      <section>
        <span className="sn-dj-k">Where it picks from</span>
        <div className="sn-ask-chips">
          {DJ_TYPES.map((t) => (
            <Chip key={t} check selected={types.includes(t)} onClick={() => toggleType(t)}>
              {TYPE_LABEL[t]}
            </Chip>
          ))}
        </div>
        {phone && isNative && (
          <div className="sn-djp-row">
            <div>
              <span>Only downloaded songs on mobile data</span>
              <i>Saves data on the phone</i>
            </div>
            <Toggle label="Only downloaded songs on mobile data" checked={prefs.dataSaver} onChange={(v) => djStore.setPref('dataSaver', v)} />
          </div>
        )}
      </section>
      <section>
        <b className="sn-djp-title">What it has learned</b>
        <span className="sn-dj-k">From what you skip, play through and save</span>
        {learned.more.length || learned.less.length ? (
          <>
            {learned.more.length > 0 && (
              <div className="sn-djp-tags">
                <span className="sn-djp-lk">
                  <Icon name="trending_up" />
                  Plays more
                </span>
                {learned.more.map((x) => (
                  <span key={x} className="sn-djp-tag">
                    {x}
                  </span>
                ))}
              </div>
            )}
            {learned.less.length > 0 && (
              <div className="sn-djp-tags">
                <span className="sn-djp-lk is-less">
                  <Icon name="trending_down" />
                  Plays less
                </span>
                {learned.less.map((x) => (
                  <span key={x} className="sn-djp-tag">
                    {x}
                  </span>
                ))}
              </div>
            )}
            <Button variant="text" size="sm" icon="restart_alt" onClick={() => djStore.resetLearned()}>
              Forget it
            </Button>
          </>
        ) : (
          <p className="sn-djp-none">Nothing yet. It starts learning from the next song.</p>
        )}
      </section>
      {run && (
        <Button variant="outlined" icon="stop_circle" className="sn-ask-stop" onClick={() => askStore.stopDj()}>
          Stop the DJ
        </Button>
      )}
    </div>
  )
}

function OnAir() {
  const run = useDj().run
  const voice = useDj().doc.prefs.voice
  const [, tick] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(t)
  }, [])
  if (!run) return null
  const from = run.mode.endless ? 'Anything' : TYPE_LABEL[run.mode.types[0]]
  const min = Math.max(1, Math.round((Date.now() - run.startedAt) / 60_000))
  return (
    <div className="sn-ask-air">
      <span className="sn-ask-onair">
        <Eq />
        On air
      </span>
      <span className="sn-ask-air-t">
        {from} · {min} min
      </span>
      <IconButton icon={voice ? 'record_voice_over' : 'voice_over_off'} label={voice ? 'Voice on' : 'Voice off'} size="sm" pressed={voice} bare={!voice} onClick={() => djStore.setPref('voice', !voice)} />
      <IconButton icon="tune" label="DJ settings" size="sm" onClick={() => askStore.setMode('djsettings')} />
      <Button variant="text" size="sm" onClick={() => askStore.stopDj()}>
        Stop
      </Button>
    </div>
  )
}

export function AskPanel({ phone }: { phone?: boolean }) {
  const ask = useAsk()
  const run = useDj().run
  const { data } = useLibrary()
  useGenres()
  useHistory()
  useLikedIndex()
  const p = usePlayer()
  const [text, setText] = useState('')
  const [ideaRotation, setIdeaRotation] = useState(0)
  const bodyRef = useRef<HTMLDivElement>(null)
  const mode = ask.mode
  const dj = mode === 'dj' || mode === 'djsettings'
  const cur = p.index >= 0 && data ? data.tracks[p.queue[p.index]] : undefined
  const artist = cur?.artist
  const hasCurrent = !!cur
  const lib = djLibrary()
  const ideas = useMemo(() => suggestions(lib, hasCurrent, seeded(ask.suggestionEpoch), ideaRotation), [lib, hasCurrent, ask.suggestionEpoch, ideaRotation])

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = mode === 'start' || mode === 'djsettings' ? 0 : bodyRef.current.scrollHeight
  }, [mode, ask.chat.length, ask.djTalk.length, p.index])

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!text.trim() || mode === 'thinking') return
    if (mode === 'dj') askStore.tellDj(text)
    else askStore.ask(text)
    setText('')
  }
  const steers: [IconName, string][] = [
    ['spa', 'Calmer'],
    ['bolt', 'More energy'],
    ...(artist ? ([['person_remove', `Less ${artist}`]] as [IconName, string][]) : []),
    ['casino', 'Surprise me'],
    ['check', 'Keep it like this'],
  ]
  const songs = data ? Object.keys(data.tracks).length : 0

  const start = (
    <div className="sn-ask-start">
      <div className="sn-ask-hello">
        <Spark />
        <div>
          <b>What do you feel like?</b>
          <span>Start the DJ, ask for a queue, change what plays next, or ask about your music. It only uses your library.</span>
        </div>
      </div>
      <DjCard />
      {ideas.length > 0 && (
        <section className="sn-ask-group">
          <div className="sn-ask-ideas-head">
            <span className="sn-ask-k"><Icon name="auto_awesome" /> Ideas from your library</span>
            <IconButton icon="refresh" label="Refresh suggestions" size="sm" onClick={() => setIdeaRotation((n) => n + 1)} />
          </div>
          <div className="sn-ask-chips">
            {ideas.map((s) => (
              <button key={s} type="button" className="sn-ask-chip" onClick={() => askStore.ask(s)}>
                {s}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )

  const chat = (
    <div className="sn-ask-chat">
      {ask.chat.map((m, i) =>
        m.from === 'you' ? (
          <div key={m.id} className="sn-ask-me">
            {m.text}
          </div>
        ) : (
          <BotMsg key={m.id} m={m} last={i === ask.chat.length - 1} />
        ),
      )}
      {mode === 'thinking' && (
        <div className="sn-ask-bot is-thinking">
          <Spark />
          <span className="dots">
            <i />
            <i />
            <i />
          </span>
          <span>Looking through {songs.toLocaleString('en-GB')} songs…</span>
        </div>
      )}
    </div>
  )

  return (
    <div className={`sn-ask ${phone ? 'is-phone' : ''} ${dj ? 'is-dj' : ''}`}>
      <header className="sn-ask-head">
        {mode === 'djsettings' ? <IconButton icon="arrow_back" label="Back" size="sm" onClick={() => askStore.setMode(run ? 'dj' : 'start')} /> : <Spark />}
        <div className="sn-ask-title">
          <b>{mode === 'djsettings' ? 'DJ settings' : 'Ask Sonnar'}</b>
          <span>{mode === 'djsettings' ? 'Also in Settings › DJ' : run ? 'Your DJ is on air' : 'About your library and what you play'}</span>
        </div>
        {(mode === 'chat' || mode === 'thinking') && <IconButton icon="edit_square" label="New chat" size="sm" onClick={() => askStore.newChat()} />}
        {mode === 'dj' && <IconButton icon="forum" label="Ask about your music" size="sm" onClick={() => askStore.setMode(ask.chat.length ? 'chat' : 'start')} />}
        <IconButton icon={phone ? 'keyboard_arrow_down' : 'close'} label="Close" size="sm" onClick={() => askStore.close()} />
      </header>
      {mode === 'dj' && <OnAir />}
      <div className="sn-ask-body" ref={bodyRef}>
        {mode === 'start' ? start : mode === 'dj' ? <Booth /> : mode === 'djsettings' ? <DjSettings phone={phone} /> : chat}
      </div>
      {mode !== 'djsettings' && (
        <footer className="sn-ask-foot">
          {mode === 'start' && !phone && cur && (
            <div className="sn-ask-about">
              <Art fileId={data?.albums[cur.albumId]?.cover} />
              <span>
                About what’s playing: <b>{cur.title}</b> · {cur.artist}
              </span>
            </div>
          )}
          {mode === 'dj' && (
            <div className="sn-ask-steer">
              {steers.map(([icon, label]) => (
                <button key={label} type="button" className="sn-ask-chip is-small" onClick={() => askStore.tellDj(label)}>
                  <Icon name={icon} />
                  {label}
                </button>
              ))}
            </div>
          )}
          <form className="sn-ask-input" onSubmit={send}>
            <input value={text} disabled={mode === 'thinking'} placeholder={mode === 'dj' ? 'Talk to the DJ' : mode === 'start' ? 'Ask about your music' : 'Ask a follow-up'} aria-label={mode === 'dj' ? 'Talk to the DJ' : 'Ask Sonnar'} onChange={(e) => setText(e.target.value)} />
            {text ? <IconButton icon="arrow_upward" label="Send" variant="filled" size="sm" type="submit" /> : null}
          </form>
          <span className="sn-ask-fine">{mode === 'dj' ? 'The DJ only plays your library. It learns from what you skip.' : 'Uses only your library and listening history. It can get things wrong.'}</span>
        </footer>
      )}
    </div>
  )
}

/** The phone sheet: Ask Sonnar over everything, a grab handle on top. */
/**
 * Phone: Ask Sonnar in the kit bottom Sheet (scrim, drag handle, drag down to close, Esc / Back, focus kept inside).
 * It rests part-way up for the start screen and goes to full height for a conversation or the DJ; drag or tap the
 * handle to change that.
 */
export function AskSheet({ open }: { open: boolean }) {
  const { mode } = useAsk()
  const tall = mode !== 'start'
  const [expanded, setExpanded] = useState(tall)
  useEffect(() => {
    if (tall) setExpanded(true)
  }, [tall])
  return (
    <Sheet open={open} onClose={() => askStore.close()} label="Ask Sonnar" closeButton={false} expandable rest="22%" expanded={expanded} onExpandedChange={setExpanded} bodyClassName="sn-ask-sheetbody">
      <AskPanel phone />
    </Sheet>
  )
}
