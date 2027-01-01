/** The playlist of the month and of the year (1 Jan 2027): what is in them, and which one shows. */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { ENOUGH, leadText, MONTH_SIZE, playsText, topLists, whyText } from '../src/lib/topLists.ts'

const songs = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`s${i}`, { id: `s${i}`, title: `Song ${i}`, duration: 200 }]))
const ms = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()
/** songs s0 … s(n-1): the first one `n` times, the last one once, all in that month */
const month = (y: number, m: number, n: number, from = 0) => Array.from({ length: n }, (_, i) => Array.from({ length: n - i }, (_, k) => ({ at: ms(y, m, 1 + (k % 25), 13) / 1000, trackId: `s${from + i}` }))).flat()
const run = (plays: { at: number; trackId: string }[], now: number, cut = now) => topLists(songs, [...plays].sort((a, b) => a.at - b.at), now, cut)

describe('topLists', () => {
  test('most played first, with the plays, and no more than fit', () => {
    const { month: l } = run(month(2026, 12, 60), ms(2026, 12, 29))
    assert.equal(l?.title, 'December')
    assert.equal(l.trackIds.length, MONTH_SIZE)
    assert.deepEqual(l.trackIds.slice(0, 2), ['s0', 's1'])
    assert.equal(playsText(l, 's0'), '60 plays')
    assert.equal(l.done, false)
    assert.equal(l.lastDay, '31 December')
  })
  test('the finished month stays until the new one has enough songs', () => {
    const december = month(2026, 12, 40)
    const first = run(december, ms(2027, 1, 1)).month
    assert.equal(first?.id, 'month-2026-12')
    assert.equal(first.done, true)
    assert.equal(run([...december, ...month(2027, 1, ENOUGH - 1)], ms(2027, 1, 28)).month?.title, 'December')
    assert.equal(run([...december, ...month(2027, 1, ENOUGH)], ms(2027, 1, 28)).month?.id, 'month-2027-01')
  })
  test('the finished year stays all January', () => {
    const plays = [...month(2026, 11, 40), ...month(2027, 1, 40)]
    assert.equal(run(plays, ms(2027, 1, 31)).year?.title, '2026')
    assert.equal(run(plays, ms(2027, 2, 1)).year?.title, '2027')
  })
  test('when the year before has nothing, the new one shows at once', () => {
    assert.equal(run(month(2027, 1, 40), ms(2027, 1, 28)).year?.title, '2027')
  })
  test('too few songs are not a playlist', () => {
    assert.deepEqual(run(month(2026, 12, 9), ms(2026, 12, 29)), { month: null, year: null })
    assert.deepEqual(run([], ms(2026, 12, 29)), { month: null, year: null })
  })
  test('plays after the morning, of other months and of songs that are gone don’t count', () => {
    const extra = [{ at: ms(2026, 12, 29, 9) / 1000, trackId: 's11' }, { at: ms(2026, 11, 30, 23) / 1000, trackId: 's11' }, { at: ms(2026, 12, 2) / 1000, trackId: 'gone' }]
    const { month: l } = run([...month(2026, 12, 12), ...extra], ms(2026, 12, 29), ms(2026, 12, 29, 6))
    assert.equal(l?.plays.s11, 1)
    assert.ok(!l.trackIds.includes('gone'))
  })
  test('the year says in which month a song was played most', () => {
    const { year: l } = run([...month(2026, 5, 12), ...month(2026, 11, 6)], ms(2026, 12, 29))
    assert.equal(l && playsText(l, 's0'), '18 plays, most in May')
    assert.equal(l && playsText(l, 's11'), '1 play, most in May')
  })
  test('the words, while it runs and once it is over', () => {
    const plays = month(2026, 12, 40)
    const now = run(plays, ms(2026, 12, 29)).month!
    const over = run(plays, ms(2027, 1, 1)).month!
    assert.equal(leadText(now, 'Rotoscope'), 'What you play most this month, led by Rotoscope')
    assert.equal(leadText(over, 'Rotoscope'), 'What you played most in December, led by Rotoscope')
    assert.equal(whyText(over), 'The songs you played most in December, the most played first')
    assert.ok(leadText(now, 'x'.repeat(80)).endsWith('…'))
  })
})
