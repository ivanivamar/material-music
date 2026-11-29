/** Ask Sonnar (filled in by the Ask phase). */
import { IconButton } from '../components/ui'
import { askStore } from './askStore'

export function AskPanel({ phone }: { phone?: boolean }) {
  return (
    <div className={`sn-ask ${phone ? 'is-phone' : ''}`}>
      <IconButton icon="close" label="Close" onClick={() => askStore.close()} />
    </div>
  )
}
