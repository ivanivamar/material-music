export function coverSwipeAxis(dx: number, dy: number): 'horizontal' | 'vertical' | null {
  if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return null
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'horizontal' : 'vertical'
}

export function coverSwipeDirection(dx: number): 'next' | 'back' | null {
  if (dx <= -64) return 'next'
  if (dx >= 64) return 'back'
  return null
}
