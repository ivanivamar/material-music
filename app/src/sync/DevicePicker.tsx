/**
 * Play on (DS DevicePicker): this computer / this phone, then your other devices (Sonnar open on them, same
 * account, through playerSync). Picking one shows Connecting…, then Playing. Desktop: a popover above the
 * speaker button in the player bar; phone: a bottom sheet from the full player. There are no speakers or TVs:
 * Sonnar only hands playback to its own devices.
 */
import { useEffect, useState } from 'react'
import { Icon, type IconName } from '../design/icons'
import { Eq, IconButton } from '../components/ui'
import { useLibrary } from '../state/library'
import { usePlayer, type RemoteDevice } from '../state/player'
import { nowPlayingStore } from '../state/nowPlaying'
import { syncStore, useSync } from './playerSync'

const iconOf = (d: Pick<RemoteDevice, 'platform'>): IconName => (d.platform === 'android' ? 'smartphone' : 'computer')

export function DevicePicker({ phone }: { phone?: boolean }) {
  const sync = useSync()
  const p = usePlayer()
  const { data } = useLibrary()
  const [connecting, setConnecting] = useState<string | null>(null)
  // Connecting… until the other device reports it plays (or a few seconds pass)
  useEffect(() => {
    if (!connecting) return
    if (p.remote?.id === connecting) return setConnecting(null)
    const t = window.setTimeout(() => setConnecting(null), 6000)
    return () => window.clearTimeout(t)
  }, [connecting, p.remote?.id])

  const titleOf = (id: string | null | undefined) => (id ? data?.tracks[id]?.title : undefined)
  const hereId = p.index >= 0 ? p.queue[p.index] : null
  const close = () => nowPlayingStore.setDevices(false)
  const row = (key: string, icon: IconName, name: string, sub: string, on: boolean, busy: boolean, pick: (() => void) | null, off?: boolean) => (
    <button
      key={key}
      type="button"
      className={`sn-dev-row ${on ? 'is-on' : ''} ${busy ? 'is-busy' : ''} ${off ? 'is-off' : ''}`}
      aria-pressed={on}
      disabled={!pick && !on}
      onClick={() => pick?.()}
    >
      <span className="ic">
        <Icon name={icon} filled={on} />
      </span>
      <span className="tx">
        <b>{name}</b>
        <span>{busy ? 'Connecting…' : sub}</span>
      </span>
      {busy ? <span className="sn-dev-spin" aria-hidden /> : on && p.playing ? <Eq /> : null}
    </button>
  )

  const here = !p.remote
  return (
    <div className={`sn-dev ${phone ? 'is-phone' : ''}`} role="dialog" aria-label="Play on">
      <div className="sn-dev-head">
        <b>Play on</b>
        {!phone && <IconButton icon="close" label="Close" size="sm" onClick={close} />}
      </div>
      {row(
        'me',
        phone ? 'smartphone' : 'computer',
        phone ? 'This phone' : 'This computer',
        here ? (p.playing ? 'Playing here' : hereId ? 'Paused here' : sync.me.name) : `Following ${p.remote!.name}`,
        here,
        false,
        here
          ? null
          : () => {
              syncStore.playHere()
              close()
            },
      )}
      <span className="sn-dev-k">Your other devices</span>
      {sync.devices.length ? (
        sync.devices.map((d) => {
          const on = p.remote?.id === d.id
          const sub = !d.online ? 'Offline' : on ? `Playing · ${titleOf(hereId) ?? ''}` : d.playing ? `Playing ${titleOf(d.trackId) ?? ''}`.trim() : 'Sonnar is open'
          return row(
            d.id,
            iconOf(d),
            d.name,
            sub,
            on,
            connecting === d.id,
            d.online && !on && (p.remote || p.index >= 0)
              ? () => {
                  setConnecting(d.id)
                  syncStore.playOn(d.id)
                }
              : null,
            !d.online,
          )
        })
      ) : (
        <p className="sn-dev-note">
          <Icon name="devices" />
          Open Sonnar on another computer or phone signed in to this account and it shows up here.
        </p>
      )}
      {sync.status === 'error' && sync.error && <p className="sn-dev-note sn-t-danger">{sync.error}</p>}
      <p className="sn-dev-note">
        <Icon name="info" />
        One device plays at a time. Starting music on one pauses the others.
      </p>
    </div>
  )
}
