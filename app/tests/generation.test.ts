/**
 * Guard rails for every generator (DJ, Daily Mixes, radio), Dec 2026:
 *   - no filler (intros, interludes, short songs outside short-song genres; isFiller) is ever picked
 *   - a genre session / mix / radio keeps to what it's about: songs mostly of those genres first,
 *     albums that only list the genre third come in only when nothing closer is left, and never
 *     songs from unrelated genres to fill a gap
 */
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildLibrary, buildSession, genreFamily, genreFit, isFiller, MIN_SONG_SECONDS, seeded, type DjLibrary, type Mode, type Theme } from '../src/dj/engine.ts'
import { buildMixSet, mixDay, neighbourWeights, radioBatch, radioProfile, type MixInput } from '../src/lib/mixing.ts'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-20T12:00:00Z')

type T = Parameters<typeof buildLibrary>[0]['tracks'] extends Iterable<infer X> ? X : never

/** artists of a few clear scenes, each album's genres in ranked order; every 5th song a short interlude */
const SCENES: [scene: string, genres: string[], artists: number][] = [
  ['mc', ['Metalcore', 'Post-Hardcore'], 8],
  ['dc', ['Deathcore', 'Metalcore'], 5],
  ['pp', ['Pop Punk', 'Emo', 'Metalcore'], 6],
  ['jp', ['J-Pop', 'Pop'], 6],
  ['sg', ['Shoegaze', 'Dream Pop'], 6],
  ['jz', ['Jazz'], 5],
]

function makeLib(): DjLibrary {
  const tracks: T[] = []
  const albums: Record<string, { id: string; title: string; year: number }> = {}
  const genreOf: Record<string, string[]> = {}
  const rng = seeded(7)
  for (const [scene, genres, n] of SCENES)
    for (let a = 0; a < n; a++)
      for (let al = 0; al < 2; al++) {
        const albumId = `${scene}${a}-${al}`
        albums[albumId] = { id: albumId, title: albumId, year: 2005 + Math.floor(rng() * 15) }
        genreOf[albumId] = genres
        for (let k = 0; k < 10; k++)
          tracks.push({
            id: `${albumId}.${k}`,
            title: `${albumId} ${k}`,
            artist: `${scene} artist ${a}`,
            artistId: `${scene}-${a}`,
            albumId,
            track: k + 1,
            duration: k % 5 === 0 ? 40 + Math.floor(rng() * 130) : 185 + Math.floor(rng() * 200),
            addedAt: new Date(NOW - 300 * DAY).toISOString(),
          })
      }
  return buildLibrary({ tracks, albums, genreOf: (id) => genreOf[id] ?? [], plays: [], now: NOW })
}

const LIB = makeLib()
const sceneOf = (id: string) => id.replace(/\d.*$/, '')
const dur = (id: string) => LIB.byId.get(id)!.duration
/** pop punk is a short-song genre: its short songs may stay; every other scene here has normal-length albums */
const okLength = (id: string) => dur(id) >= MIN_SONG_SECONDS || sceneOf(id) === 'pp'

function runDj(m: Mode, sessions: number, seed: number) {
  const rng = seeded(seed)
  const used = new Set<string>()
  let last: Theme | null = null
  let lastSongs: string[] | undefined
  const out: { songs: string[]; theme: Theme; note: string | null }[] = []
  for (let s = 0; s < sessions; s++) {
    const p = buildSession(LIB, m, { used, last, lastSongs, rng, n: s + 1 })
    if (!p) break
    out.push(p)
    p.songs.forEach((id) => used.add(id))
    last = p.theme
    lastSongs = p.songs
  }
  return out
}

describe('short songs', () => {
  test('are known by id but not in the pool (outside short-song genres)', () => {
    assert.ok(LIB.shortCount > 0)
    assert.ok(LIB.tracks.every((t) => okLength(t.id)))
    assert.ok(LIB.byId.size === LIB.tracks.length + LIB.shortCount)
  })

  test('never come up in DJ runs, mixes or radios', () => {
    for (let seed = 1; seed <= 10; seed++)
      for (const s of runDj({ types: ['genre', 'never', 'forgotten', 'new'], genres: [], endless: true }, 8, seed)) for (const id of s.songs) assert.ok(okLength(id), id)
    for (const m of buildMixSet(mixInput()).items) for (const id of m.trackIds) assert.ok(okLength(id), id)
    const prof = radioProfile(LIB, { type: 'song', id: 'mc0-0.0' })! // a short seed still starts a radio
    const picks = radioBatch(LIB, prof, { used: new Set(), neighbours: neighbourWeights(LIB, prof, null), size: 25, rng: seeded(1) })
    for (const t of picks) assert.ok(okLength(t.id), t.id)
  })
})

describe('what counts as filler', () => {
  const song = (title: string, duration: number) => ({ title, duration })
  test('titles that say intro / interlude / skit, under four minutes', () => {
    for (const title of ['Intro', 'Outro', 'Interlude', 'Skit', 'Prelude', 'The Prologue', 'Lost (Interlude)', 'Intro - Awakening', 'Interlude: Rain'])
      assert.ok(isFiller(song(title, 95), 230, ['metalcore']), title)
    assert.ok(!isFiller(song('Introduction to Pain', 150), 120, ['hardcore']))
    assert.ok(!isFiller(song('Prelude to Ruin', 320), 230, ['metalcore']), 'long songs keep their title')
    assert.ok(!isFiller(song('Intro', 0), null, []), 'unknown length stays')
  })
  test('short songs on normal albums are filler; short-song albums and genres keep theirs', () => {
    assert.ok(isFiller(song('Untitled', 150), 230, ['metalcore']))
    assert.ok(isFiller(song('Untitled', 150), null, ['jazz']))
    assert.ok(!isFiller(song('Fast song', 125), 140, ['hardcore']), 'hardcore album of 2-minute songs')
    assert.ok(!isFiller(song('Blast', 50), 65, ['grindcore']), 'grind album')
    assert.ok(!isFiller(song('Short one', 140), 150, ['rock']), 'an album of short songs, any genre')
    assert.ok(!isFiller(song('Pop punk song', 165), 190, ['pop punk']))
    assert.ok(isFiller(song('Noise', 20), 140, ['hardcore']), 'a 20 s bit on a hardcore album')
    assert.ok(isFiller(song('Untitled', 150), 230, ['post hardcore']), 'post-hardcore is not a short-song genre')
    assert.ok(!isFiller(song('Anything', 181), 300, ['metalcore']))
  })
  test('in a library: the punk album stays whole, the metalcore intro goes', () => {
    const tr = (id: string, albumId: string, title: string, duration: number) => ({ id, title, artist: albumId, artistId: albumId, albumId, track: 1, duration, addedAt: '2026-01-01T00:00:00Z' })
    const lib = buildLibrary({
      tracks: [
        ...[110, 125, 98, 140, 132, 105].map((d, i) => tr(`punk.${i}`, 'punk', `Song ${i}`, d)),
        tr('mc.0', 'mc', 'Intro', 70),
        ...[240, 225, 260, 250].map((d, i) => tr(`mc.${i + 1}`, 'mc', `Song ${i}`, d)),
        tr('mc.5', 'mc', 'Breather', 120),
      ],
      albums: {},
      genreOf: (id) => (id === 'punk' ? ['Hardcore Punk'] : ['Metalcore']),
      plays: [],
      now: NOW,
    })
    assert.deepEqual(lib.tracks.filter((t) => t.albumId === 'punk').length, 6)
    assert.deepEqual(lib.tracks.filter((t) => t.albumId === 'mc').map((t) => t.id), ['mc.1', 'mc.2', 'mc.3', 'mc.4'])
    assert.equal(lib.shortCount, 2)
    assert.ok(lib.byId.has('mc.0'))
  })
})

describe('DJ genre sessions keep to their genres', () => {
  test('picked Metalcore: metalcore and deathcore-metalcore, not pop punk that lists it third', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const run = runDj({ types: ['genre'], genres: ['metalcore'], endless: false }, 6, seed)
      assert.equal(run.length, 6)
      for (const s of run) for (const id of s.songs) assert.ok(['mc', 'dc'].includes(sceneOf(id)), `seed ${seed}: ${id} in ${s.theme.genres}`)
    }
  })

  test('picked genres never fall back to a Wildcard or other genres, even when used up', () => {
    // 6 jazz artists × 2 albums × 8 long songs = 40 songs: 15 sessions go well past that
    for (let seed = 1; seed <= 5; seed++) {
      const run = runDj({ types: ['genre'], genres: ['jazz'], endless: false }, 15, seed)
      assert.equal(run.length, 15)
      for (const s of run) {
        assert.equal(s.theme.kind, 'genre')
        for (const id of s.songs) assert.equal(sceneOf(id), 'jz', id)
      }
      // no song straight back from the session before
      for (let i = 1; i < run.length; i++) assert.ok(!run[i].songs.some((id) => run[i - 1].songs.includes(id)))
    }
  })

  test("the DJ's own genre picks stay in that genre or a close neighbour", () => {
    for (let seed = 1; seed <= 20; seed++)
      for (const s of runDj({ types: ['genre'], genres: [], endless: false }, 6, seed)) {
        const fam = new Set(s.theme.genres ?? [])
        const near = new Set([...fam].flatMap((k) => LIB.neighbours.get(k) ?? []))
        for (const id of s.songs) {
          const t = LIB.byId.get(id)!
          assert.ok(genreFit(t, fam) > 0 || genreFit(t, near) >= 0.5, `${s.theme.genres}: ${id} (${t.genres})`)
        }
      }
  })

  test('one stray album does not make genres neighbours', () => {
    assert.ok(!(LIB.neighbours.get('jazz') ?? []).length)
    assert.ok((LIB.neighbours.get('j pop') ?? []).includes('pop'))
  })

  test('a genre takes its sub-genres, whole words only', () => {
    const fam = genreFamily({ ...LIB, genres: [...LIB.genres, { key: 'melodic metalcore', name: 'Melodic Metalcore', count: 1 }, { key: 'post metalcore', name: 'x', count: 1 }] }, ['metalcore'])
    assert.deepEqual(fam.sort(), ['melodic metalcore', 'metalcore'])
  })
})

function mixInput(): MixInput {
  return { lib: LIB, day: mixDay(NOW), recent90: new Map(), historyStart: 0, totalPlays: 0, artistName: (id) => id }
}

describe('Daily Mixes', () => {
  test('a metalcore mix holds metalcore albums, not pop punk that lists it third', () => {
    const set = buildMixSet(mixInput())
    assert.ok(set.items.length > 0)
    for (const m of set.items.filter((x) => x.kind === 'daily')) {
      const keys = new Set(m.genres ?? [])
      for (const id of m.trackIds) assert.ok(genreFit(LIB.byId.get(id)!, keys) >= 0.5, `${m.title}: ${id}`)
    }
  })
})

describe('radio', () => {
  test('a metalcore radio plays metalcore-ish songs only, never jazz or j-pop', () => {
    const prof = radioProfile(LIB, { type: 'artist', id: 'mc-0' })!
    const used = new Set<string>()
    for (let b = 0; b < 8; b++) {
      const picks = radioBatch(LIB, prof, { used, neighbours: neighbourWeights(LIB, prof, null), size: 10, rng: seeded(b + 1), runSoFar: used.size })
      for (const t of picks) {
        assert.ok(['mc', 'dc', 'pp'].includes(sceneOf(t.id)), t.id)
        used.add(t.id)
      }
    }
  })

  test('strong matches come before weak ones', () => {
    const prof = radioProfile(LIB, { type: 'artist', id: 'mc-0' })!
    const picks = radioBatch(LIB, prof, { used: new Set(), neighbours: neighbourWeights(LIB, prof, null), size: 10, rng: seeded(3) })
    assert.ok(picks.filter((t) => sceneOf(t.id) === 'pp').length <= 1)
  })

  test('a Deezer-related artist may come in without sharing a tag', () => {
    const prof = radioProfile(LIB, { type: 'artist', id: 'sg-0' })!
    const related = ['jz-0']
    const picks = radioBatch(LIB, prof, { used: new Set(), neighbours: neighbourWeights(LIB, prof, related), related: new Set(related), size: 40, rng: seeded(1) })
    assert.ok(picks.every((t) => sceneOf(t.id) === 'sg' || t.artistId === 'jz-0'))
  })
})
