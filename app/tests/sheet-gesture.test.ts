import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideBodyGesture, listsAtTop, scrollsY, type ScrollBox } from '../src/components/ui/sheetGesture.ts'

type Box = ScrollBox & { overflow: string }
const box = (parent: Box | null, o: Partial<Box> = {}): Box => ({ parentElement: parent, scrollTop: 0, scrollHeight: 100, clientHeight: 100, overflow: 'visible', ...o })
const ov = (el: ScrollBox) => (el as Box).overflow

test('a box scrolls only when it overflows and its overflow lets it', () => {
  assert.equal(scrollsY(box(null, { scrollHeight: 500, overflow: 'auto' }), 'auto'), true)
  assert.equal(scrollsY(box(null, { scrollHeight: 500 }), 'hidden'), false)
  assert.equal(scrollsY(box(null, { scrollHeight: 100.5 }), 'auto'), false)
})

test('a list scrolled down keeps the touch, even when the sheet body above it is at the top', () => {
  // the Up next case: the body doesn't scroll (overflow hidden), the queue list inside it does
  const card = box(null)
  const body = box(card, { overflow: 'hidden' })
  const list = box(body, { overflow: 'auto', scrollHeight: 2000, clientHeight: 400, scrollTop: 600 })
  const row = box(list)
  assert.equal(listsAtTop(row, card, ov), false)
})

test('every list at its top lets the sheet take a downward pull', () => {
  const card = box(null)
  const body = box(card, { overflow: 'auto', scrollHeight: 900, clientHeight: 400 })
  const list = box(body, { overflow: 'auto', scrollHeight: 2000, clientHeight: 400 })
  assert.equal(listsAtTop(box(list), card, ov), true)
})

test('an outer scrolling body that is scrolled down also keeps the touch', () => {
  const card = box(null)
  const body = box(card, { overflow: 'auto', scrollHeight: 900, clientHeight: 400, scrollTop: 120 })
  assert.equal(listsAtTop(box(body), card, ov), false)
})

test('fractional and overscroll positions count as the top', () => {
  const card = box(null)
  assert.equal(listsAtTop(box(card, { overflow: 'auto', scrollHeight: 900, scrollTop: 0.3 }), card, ov), true)
  assert.equal(listsAtTop(box(card, { overflow: 'auto', scrollHeight: 900, scrollTop: -12 }), card, ov), true)
})

test('scrolling boxes outside the sheet are ignored', () => {
  const page = box(null, { overflow: 'auto', scrollHeight: 5000, clientHeight: 800, scrollTop: 900 })
  const card = box(page)
  assert.equal(listsAtTop(box(card), card, ov), true)
})

test('a touch is the sheet\'s only for a mostly downward pull past the slop', () => {
  assert.equal(decideBodyGesture(1, 3, 4), 'pending')
  assert.equal(decideBodyGesture(0, 12, 4), 'sheet')
  assert.equal(decideBodyGesture(0, -12, 4), 'scroll')
  assert.equal(decideBodyGesture(20, 8, 4), 'scroll')
  assert.equal(decideBodyGesture(-6, 6, 4), 'sheet')
})
