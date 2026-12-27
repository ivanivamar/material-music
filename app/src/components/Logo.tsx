/** The Material Music mark: the five bars of the design (`.mark` in styles/mm-*.css), at any size. */
export function MaterialMusicMark({ size = 40, className }: { size?: number; className?: string }) {
  return <span className={['mark', className].filter(Boolean).join(' ')} aria-hidden="true" style={{ display: 'inline-block', flex: 'none', width: size, height: size }} />
}

/** mark + name */
export function Lockup({ size = 40 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: size / 3, fontSize: Math.round(size * 0.55) }}>
      <MaterialMusicMark size={size} />
      Material Music
    </span>
  )
}
