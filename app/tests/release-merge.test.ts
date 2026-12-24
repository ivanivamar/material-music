// New Releases: MusicBrainz + Deezer lists, lib/releaseMerge.ts and the grouped search. Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromDeezer, mergeDz, mergeMb, moveKeys, sameReleaseIn } from '../src/lib/releaseMerge.ts'
import { backoffMs, recentQuery } from '../src/lib/musicbrainz.ts'
import type { Rel } from '../src/state/releases.ts'

const rel = (id: string, t: string, date: string, more: Partial<Rel> = {}): Rel => ({ id, t, a: 'Night Tide', type: 'single', date, found: 100, ...more })

test('a search keeps releases it did not return, a complete check drops them', () => {
  const prev = [rel('a', 'One', '2026-11-01', { found: 5 }), rel('b', 'Two', '2026-11-08')]
  const fresh = [rel('a', 'One', '2026-11-02')]
  assert.deepEqual(mergeMb(prev, fresh, false).rel.map((r) => r.id), ['a', 'b'])
  const full = mergeMb(prev, fresh, true).rel
  assert.deepEqual(full.map((r) => r.id), ['a'])
  assert.equal(full[0].date, '2026-11-02')
  assert.equal(full[0].found, 5)
})

test('a MusicBrainz release takes over from the Deezer one', () => {
  const out = mergeMb([rel('dz:1', 'Low Water - Single', '2026-12-04', { found: 5 })], [rel('mb', 'Low Water', '2026-12-05')], true)
  assert.deepEqual(out.moved, [['dz:1', 'mb']])
  assert.equal(out.rel.length, 1)
  assert.equal(out.rel[0].found, 5)
  assert.deepEqual(moveKeys({ 'dz:1': ['gone', 1], x: ['seen', 2] }, out.moved), { mb: ['gone', 1], x: ['seen', 2] })
})

test('a Deezer release MusicBrainz lacks stays, even after a complete check', () => {
  assert.deepEqual(mergeMb([rel('dz:1', 'Low Water', '2026-12-04')], [rel('mb', 'High Water', '2026-12-04')], true).rel.map((r) => r.id), ['mb', 'dz:1'])
})

test('Deezer does not repeat what is known', () => {
  const prev = [rel('mb', 'Low Water', '2026-12-04')]
  const shared = rel('mb2', 'Duet', '2026-12-11')
  const fresh = [rel('dz:1', 'Low Water (feat. Ado)', '2026-12-04'), rel('dz:2', 'Duet', '2026-12-11'), rel('dz:3', 'New One', '2026-12-18')]
  assert.deepEqual(mergeDz(prev, fresh, [shared]).rel.map((r) => r.id), ['mb', 'dz:3'])
})

test('Japanese and romaji titles pair by day and type, only when there is one candidate', () => {
  const dz = rel('dz:1', 'Haru', '2026-12-04')
  assert.equal(sameReleaseIn(dz, [rel('mb', '春', '2026-12-04')])?.id, 'mb')
  assert.equal(sameReleaseIn(dz, [rel('mb', '春', '2026-12-04'), rel('mb2', '夏', '2026-12-04')]), null)
  assert.equal(sameReleaseIn(dz, [rel('mb', '春', '2026-12-05')]), null)
})

test('a deluxe edition is not the album; same title a year apart is not the same', () => {
  const dz = fromDeezer({ id: 1, t: 'Tides (Deluxe)', type: 'album', date: '2026-12-04', cover: null }, 'Night Tide', 1)
  assert.equal(dz.re, 1)
  assert.equal(sameReleaseIn(dz, [rel('mb', 'Tides', '2026-12-04', { type: 'album' })]), null)
  assert.equal(sameReleaseIn(rel('dz:2', 'Tides', '2026-12-04'), [rel('mb', 'Tides', '2025-12-04')]), null)
})

test('retry waits: Retry-After when longer, else 1, 2, 4 s', () => {
  assert.deepEqual([0, 1, 2].map((i) => backoffMs(i, null)), [1000, 2000, 4000])
  assert.equal(backoffMs(0, '5'), 5000)
  assert.equal(backoffMs(2, '1'), 4000)
  assert.equal(backoffMs(0, '900'), 30000)
  assert.equal(backoffMs(0, 'Wed, 21 Oct 2026 07:28:00 GMT'), 1000)
})

test('one search for many artists', () => {
  assert.equal(recentQuery(['x', 'y'], '2026-06'), 'arid:(x OR y) AND firstreleasedate:[2026-06 TO *]')
})
