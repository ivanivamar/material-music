/**
 * Bottom sheet touch decisions (Sheet.tsx), kept free of the DOM so they can be tested.
 *
 * A touch in the sheet's body belongs to the list under the finger unless every scrolling box between the
 * finger and the sheet is already at its top; only then may a downward pull move the sheet. The choice is
 * made once per touch: a touch that started as a scroll stays a scroll, even when the list reaches its top.
 */

/** The parts of an element the decision reads. */
export interface ScrollBox {
  parentElement: ScrollBox | null
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

/** Whether a box scrolls vertically: it overflows, and its overflow-y lets it scroll. */
export function scrollsY(el: ScrollBox, overflowY: string): boolean {
  return el.scrollHeight > el.clientHeight + 1 && /^(auto|scroll|overlay)$/.test(overflowY)
}

/**
 * True when every vertically scrolling box from `target` up to and including `stop` is at its top, so a
 * downward pull can't scroll anything and may move the sheet. `overflowOf` reads overflow-y (getComputedStyle).
 */
export function listsAtTop(target: ScrollBox | null, stop: ScrollBox, overflowOf: (el: ScrollBox) => string): boolean {
  for (let el = target; el; el = el.parentElement) {
    // half a pixel: Android reports fractional scroll positions, and an overscroll bounce can go below 0
    if (scrollsY(el, overflowOf(el)) && el.scrollTop > 0.5) return false
    if (el === stop) break
  }
  return true
}

export type BodyGesture = 'pending' | 'sheet' | 'scroll'

/**
 * What a touch in the body becomes once it has moved past `slop`: the sheet only for a pull that is mostly
 * downward; anything else (up, sideways) is the list's.
 */
export function decideBodyGesture(dx: number, dy: number, slop: number): BodyGesture {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return 'pending'
  return dy > 0 && dy >= Math.abs(dx) ? 'sheet' : 'scroll'
}
