export function releaseSwipeAction(dx: number, cancelled: boolean): 'seen' | 'dismiss' | null {
  if (cancelled) return null
  if (dx < -90) return 'dismiss'
  if (dx > 90) return 'seen'
  return null
}
