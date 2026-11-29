/**
 * The Sonnar mark (public/brand, from the logo handoff). Never redrawn: the SVG files are used as they are.
 * Under 32px the small variant (heavier ring, bigger play and dot) stays readable.
 */
const BASE = import.meta.env.BASE_URL

export function SonnarMark({ size = 40, className }: { size?: number; className?: string }) {
  const file = size < 32 ? 'sonnar-mark-small.svg' : 'sonnar-mark.svg'
  return <img className={className} src={`${BASE}brand/${file}`} width={size} height={size} alt="" draggable={false} />
}

/** mark + wordmark as live text, as the sidebar sets it */
export function Lockup({ size = 40 }: { size?: number }) {
  return (
    <span className="sn-lockup" style={{ display: 'inline-flex', alignItems: 'center', gap: size / 5 }}>
      <SonnarMark size={size} />
      <span style={{ font: `700 ${Math.round(size * 0.55)}px/1 var(--font-sans)`, letterSpacing: '-0.02em' }}>Sonnar</span>
    </span>
  )
}

/** @deprecated old names, kept for the dev pages */
export const PortholeMark = SonnarMark
export const PelagicMark = SonnarMark
