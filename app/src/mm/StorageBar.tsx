/** What the phone's storage holds: Material Music, other apps, and the room left. */
import { fmtBytes } from '../state/views'

export function StorageBar({ used, free, total }: { used: number; free: number; total: number }) {
  const share = (b: number) => (total ? `${Math.min(100, (b / total) * 100)}%` : '0%')
  const rest = Math.max(0, total - free - used)
  return (
    <span className="sba" style={{ display: 'block' }}>
      <span className="sbr" aria-hidden="true">
        <i style={{ width: share(used) }} />
        <b style={{ width: share(rest) }} />
      </span>
      <span className="sbl">
        <span>
          <i />
          Material Music<small>{used ? fmtBytes(used) : 'Nothing'}</small>
        </span>
        <span>
          <b />
          Other apps<small>{fmtBytes(rest)}</small>
        </span>
        <span>
          <u />
          Free<small>{fmtBytes(free)}</small>
        </span>
      </span>
    </span>
  )
}
