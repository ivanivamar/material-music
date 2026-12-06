const SLOP = 8
const SWIPE = 90

export function queueGestureAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
}

export function queueSwipeAction(dx: number, removable: boolean, likeable: boolean): 'remove' | 'like' | null {
  if (dx <= -SWIPE && removable) return 'remove'
  if (dx >= SWIPE && likeable) return 'like'
  return null
}

export function queueDropIndex(from: number, over: number, after: boolean): number {
  const insertion = over + (after ? 1 : 0)
  return from < insertion ? insertion - 1 : insertion
}
