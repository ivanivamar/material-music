/** The DJ's recap of the year (src/dj/recap.ts): its season, what goes in, and what it says. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buildLibrary, MAX_SIZE, MIN_SIZE, seeded } from '../src/dj/engine.ts'
import { buildRecap, recapYear, type RecapPlan } from '../src/dj/recap.ts'
import { topLists } from '../src/lib/topLists.ts'

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime()
const NOW = at(2027, 1, 1)

/** `n` played songs by `artists` artists (song 0 played most), and `late` songs added in December and never played */
function make({ n = 60, artists = 20, late = 8, now = NOW, tie = false } = {}) {
  const tracks = Array.from({ length: n + late }, (_, i) => ({ id: `t${i}`, title: `Song ${i}`, artist: `Artist ${i % artists}`, artistId: `a${i % artists}`, albumId: `b${i}`, track: 1, duration: 240, addedAt: new Date(i < n ? at(2026, 3, 1) : at(2026, 12, 20)).toISOString() }))
  const plays = tracks.slice(0, n).flatMap((t, i) => Array.from({ length: Math.max(2, 64 - (tie && i === 1 ? 0 : i)) }, (_, k) => ({ trackId: t.id, at: Math.floor(at(2026, 11, 1 + (k % 28)) / 1000) })))
  const albums = Object.fromEntries(tracks.map((t) => [t.albumId, { id: t.albumId, title: t.albumId }]))
  const lib = buildLibrary({ tracks, albums, genreOf: () => [], plays, now })
  const top = topLists(Object.fromEntries(tracks.map((t) => [t.id, t])), plays, now, now).year!
  return { lib, top }
}
function run(f: ReturnType<typeof make>, sessions: number, seed = 1): RecapPlan[] {
  const rng = seeded(seed)
  const used = new Set<string>()
  const out: RecapPlan[] = []
  for (let n = 1; n <= sessions; n++) {
    const s = buildRecap(f.lib, f.top, { used, lastSongs: out.at(-1)?.songs, n, rng })!
    s.songs.forEach((id) => used.add(id))
    out.push(s)
  }
  return out
}

describe('the recap of the year', () => {
  test('its season is 18 December to 31 January', () => {
    assert.equal(recapYear(at(2026, 12, 17)), null)
    assert.equal(recapYear(at(2026, 12, 18)), 2026)
    assert.equal(recapYear(at(2027, 1, 31)), 2026)
    assert.equal(recapYear(at(2027, 2, 1)), null)
  })

  test('opens with the song of the year and says so once', () => {
    for (let seed = 1; seed < 30; seed++) {
      const [a, b] = run(make(), 2, seed)
      assert.equal(a.songs[0], 't0')
      assert.match(a.line, /^Happy New Year\. You played this one 64 times, more than anything else\.$/)
      assert.equal(a.why.t0, '64 plays, your most played')
      assert.doesNotMatch(b.line, /Happy New Year|64 times/)
    }
  })

  test('two songs as many times: neither is called the most played', () => {
    const [a] = run(make({ tie: true }), 1)
    assert.match(a.line, /and nothing more than that/)
    assert.ok(!Object.values(a.why).some((w) => w.includes('your most played')))
  })

  test('mostly the most played, with one or two added lately', () => {
    for (let seed = 1; seed < 40; seed++)
      for (const s of run(make(), 2, seed)) {
        assert.ok(s.songs.length >= MIN_SIZE && s.songs.length <= MAX_SIZE)
        assert.equal(new Set(s.songs).size, s.songs.length)
        const late = s.songs.filter((id) => s.why[id] === 'added in December')
        assert.ok(late.length >= 1 && late.length <= 2, `${late.length} late songs`)
        assert.ok(s.songs.every((id) => late.includes(id) || / plays?/.test(s.why[id])))
      }
  })

  test('no song twice and no artist twice in a row while there are enough', () => {
    const sessions = run(make(), 6, 3)
    const all = sessions.flatMap((s) => s.songs)
    assert.equal(new Set(all).size, all.length)
    for (const s of sessions) s.songs.forEach((id, i) => i && assert.notEqual(+id.slice(1) % 20, +s.songs[i - 1].slice(1) % 20))
  })

  test('goes on when the list is through, never with the songs just played', () => {
    const sessions = run(make({ n: 20, late: 0 }), 12, 5)
    for (let i = 1; i < sessions.length; i++) assert.ok(!sessions[i].songs.some((id) => sessions[i - 1].songs.includes(id)))
  })

  test('the words give away no number of songs and never say all year', () => {
    for (let seed = 1; seed < 40; seed++)
      for (const s of run(make(), 5, seed)) assert.doesNotMatch(s.line, /all year|\b(one|two|three|six|seven|eight|nine) songs\b|next \d|countdown/i)
  })

  test('before New Year it does not wish one', () => {
    const [a] = run(make({ now: at(2026, 12, 29) }), 1)
    assert.match(a.line, /^Here's your 2026\. You played this one 64 times, /)
  })

  test('nothing to look back at: no recap', () => {
    const f = make()
    assert.equal(buildRecap({ ...f.lib, tracks: f.lib.tracks.slice(0, 3) }, f.top, { used: new Set(), n: 1 }), null)
  })
})
