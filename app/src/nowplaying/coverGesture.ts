export function coverSwipeAxis(dx: number, dy: number): 'horizontal' | 'vertical' | null {
  if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return null
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'horizontal' : 'vertical'
}

export function coverSwipeDirection(dx: number): 'next' | 'back' | null {
  if (dx <= -64) return 'next'
  if (dx >= 64) return 'back'
  return null
}

export function coverSwipeIndex(queueLength: number, index: number, repeat: string, direction: 'next' | 'back'): number | null {
  if (index < 0 || index >= queueLength) return null
  if (direction === 'next') {
    if (index < queueLength - 1) return index + 1
    return repeat === 'all' ? 0 : null
  }
  if (index > 0) return index - 1
  return repeat === 'all' && queueLength > 1 ? queueLength - 1 : null
}
