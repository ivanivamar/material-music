import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverSwipeAxis, coverSwipeDirection } from '../src/nowplaying/coverGesture.ts'

test('cover swipes only claim clearly horizontal movement', () => {
  assert.equal(coverSwipeAxis(7, 7), null)
  assert.equal(coverSwipeAxis(20, 8), 'horizontal')
  assert.equal(coverSwipeAxis(8, 20), 'vertical')
  assert.equal(coverSwipeAxis(10, 10), 'vertical')
})

test('cover swipe direction requires a deliberate distance', () => {
  assert.equal(coverSwipeDirection(-63), null)
  assert.equal(coverSwipeDirection(63), null)
  assert.equal(coverSwipeDirection(-64), 'next')
  assert.equal(coverSwipeDirection(64), 'back')
})
