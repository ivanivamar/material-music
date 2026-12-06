import { test } from 'node:test'
import assert from 'node:assert/strict'
import { releaseSwipeAction } from '../src/pages/releases/swipeGesture.ts'

test('release swipes commit only past the threshold', () => {
  assert.equal(releaseSwipeAction(-90, false), null)
  assert.equal(releaseSwipeAction(90, false), null)
  assert.equal(releaseSwipeAction(-91, false), 'dismiss')
  assert.equal(releaseSwipeAction(91, false), 'seen')
})

test('cancelled release swipes never commit', () => {
  assert.equal(releaseSwipeAction(-170, true), null)
  assert.equal(releaseSwipeAction(170, true), null)
})
