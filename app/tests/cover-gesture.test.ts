import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverSwipeAxis, coverSwipeDirection, coverSwipeIndex } from '../src/nowplaying/coverGesture.ts'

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

test('cover swipe neighbors follow queue boundaries and repeat-all', () => {
  assert.equal(coverSwipeIndex(3, 1, 'off', 'next'), 2)
  assert.equal(coverSwipeIndex(3, 1, 'one', 'back'), 0)
  assert.equal(coverSwipeIndex(3, 2, 'off', 'next'), null)
  assert.equal(coverSwipeIndex(3, 0, 'off', 'back'), null)
  assert.equal(coverSwipeIndex(3, 2, 'all', 'next'), 0)
  assert.equal(coverSwipeIndex(3, 0, 'all', 'back'), 2)
  assert.equal(coverSwipeIndex(1, 0, 'all', 'next'), 0)
  assert.equal(coverSwipeIndex(1, 0, 'all', 'back'), null)
  assert.equal(coverSwipeIndex(0, -1, 'all', 'next'), null)
})
