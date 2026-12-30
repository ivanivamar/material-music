/** Home (30 Dec 2026): why an album comes back, and what was never played. */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { addedOn, comeBack, neverPlayed } from '../src/state/homePicks.ts'

const NOW = new Date(2026, 11, 30, 13).getTime()
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 20).getTime() / 1000
const lib = (albums: Record<string, number>, added = '2024-01-01T00:00:00Z') => ({
  albums: Object.fromEntries(Object.keys(albums).map((id) => [id, { id, addedAt: added }])),
  tracks: Object.fromEntries(Object.entries(albums).flatMap(([id, n]) => Array.from({ length: n }, (_, i) => [`${id}${i}`, { id: `${id}${i}`, albumId: id }]))),
})
const why = (c: ReturnType<typeof lib>, plays: { at: number; trackId: string }[], liked: string[] = []) => comeBack(c, plays, new Set(liked), NOW)[0]?.why

describe('comeBack', () => {
  test('an album heard last week is not brought back', () => {
    assert.deepEqual(comeBack(lib({ a: 10 }), [{ at: at(2026, 12, 24), trackId: 'a0' }], new Set(), NOW), [])
  })
  test('one song over and over', () => {
    assert.equal(why(lib({ a: 10 }), [1, 2, 3, 4].map((d) => ({ at: at(2026, 11, d), trackId: 'a3' }))), 'You keep going back to one song and never heard the rest')
  })
  test('stopped after the first songs', () => {
    const c = lib({ a: 10 }, new Date(2026, 9, 20).toISOString())
    assert.equal(why(c, [0, 1, 2].map((i) => ({ at: at(2026, 10, 21) + i * 200, trackId: `a${i}` }))), 'You added it in October and stopped after three songs')
  })
  test('hearts and songs still waiting', () => {
    const plays = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4].map((i, k) => ({ at: at(2026, 11, 1) + k * 90_000, trackId: `a${i}` }))
    assert.equal(why(lib({ a: 12 }), plays, ['a0', 'a1', 'a2']), 'Three songs liked, seven still waiting')
  })
  test('a season of plays', () => {
    const plays = Array.from({ length: 24 }, (_, k) => ({ at: at(2025, 3 + (k % 3), 3 + k), trackId: `a${k % 8}` }))
    const c = lib({ a: 8, b: 4 })
    const more = Array.from({ length: 40 }, (_, k) => ({ at: at(2025, 9, 1) + k * 1000, trackId: `b${k % 4}` }))
    assert.equal(comeBack(c, [...plays, ...more], new Set(), NOW).find((x) => x.albumId === 'a')?.why, '24 plays in spring 2025, and not one since May 2025')
  })
  test('the most played album of a past year', () => {
    const plays = Array.from({ length: 20 }, (_, k) => ({ at: at(2025, 1 + (k % 5), 2), trackId: `a${k % 8}` }))
    assert.equal(why(lib({ a: 8 }), plays), 'Your most played album of 2025, last heard in May 2025')
  })
  test('the order holds all day and changes the next one', () => {
    const names = Object.fromEntries('abcdefghijkl'.split('').map((x) => [x, 5]))
    const plays = Object.keys(names).flatMap((x) => [0, 1, 2, 3, 4].map((i) => ({ at: at(2026, 10, 20) + i, trackId: `${x}${i}` })))
    const ids = (t: number) => comeBack(lib(names), plays, new Set(), t).map((x) => x.albumId).join('')
    assert.equal(ids(NOW), ids(NOW + 3_600_000))
    assert.notEqual(ids(NOW), ids(NOW + 86_400_000))
  })
})

test('every reason also comes in a few words, for the phone', () => {
  const plays = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4].map((i, k) => ({ at: at(2026, 11, 1) + k * 90_000, trackId: `a${i}` }))
  assert.equal(comeBack(lib({ a: 12 }), plays, new Set(['a0', 'a1', 'a2']), NOW)[0].short, 'Three liked, seven still waiting')
  assert.equal(comeBack(lib({ a: 10 }), plays.map((p) => ({ ...p, trackId: 'a3' })), new Set(), NOW)[0].short, 'You only play one song')
})

test('neverPlayed: no plays at all, the newest at the end', () => {
  const c = lib({ a: 3, b: 3, d: 3, e: 3 })
  const out = neverPlayed(c, [{ at: at(2026, 11, 1), trackId: 'b1' }], NOW, new Set(['a']))
  assert.equal(out.length, 3)
  assert.ok(!out.includes('b'))
  assert.equal(out[2], 'a')
})

test('addedOn', () => {
  assert.equal(addedOn(new Date(2026, 11, 30, 1).toISOString(), NOW), 'added today')
  assert.equal(addedOn(new Date(2026, 11, 29, 23).toISOString(), NOW), 'added yesterday')
  assert.equal(addedOn(new Date(2026, 11, 21).toISOString(), NOW), 'added on 21 December')
  assert.equal(addedOn(new Date(2025, 5, 2).toISOString(), NOW), 'added on 2 June 2025')
})
