import { test } from 'node:test'
import assert from 'node:assert/strict'
import { queueDropIndex, queueGestureAxis, queueSwipeAction } from '../src/nowplaying/queueGesture.ts'

test('a queue gesture waits for movement and preserves vertical scrolling', () => {
  assert.equal(queueGestureAxis(7, 7), null)
  assert.equal(queueGestureAxis(20, 8), 'x')
  assert.equal(queueGestureAxis(8, 20), 'y')
  assert.equal(queueGestureAxis(10, 10), 'y')
})

test('swipes only commit past the threshold and when their action is available', () => {
  assert.equal(queueSwipeAction(-89, true, true), null)
  assert.equal(queueSwipeAction(-90, true, true), 'remove')
  assert.equal(queueSwipeAction(90, true, true), 'like')
  assert.equal(queueSwipeAction(-120, false, true), null)
  assert.equal(queueSwipeAction(120, true, false), null)
})

test('a drop inserts before or after a row, accounting for the removed source', () => {
  assert.equal(queueDropIndex(1, 4, false), 3)
  assert.equal(queueDropIndex(1, 4, true), 4)
  assert.equal(queueDropIndex(4, 1, false), 1)
  assert.equal(queueDropIndex(4, 1, true), 2)
  assert.equal(queueDropIndex(1, 2, false), 1)
  assert.equal(queueDropIndex(1, 1, true), 1)
})
