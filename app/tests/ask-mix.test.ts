import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildLibrary, seeded } from '../src/dj/engine.ts'
import { matchingTracks, newRecipe, pickMix, recipeLabels, recipeScore, refineRecipe, removeConstraint, suggestions } from '../src/ask/mix.ts'

const now = Date.parse('2026-12-01T00:00:00Z')
const tracks = Array.from({ length: 18 }, (_, i) => ({
  id: `t${i}`,
  title: `Song ${i}`,
  artist: `Artist ${Math.floor(i / 3)}`,
  artistId: `a${Math.floor(i / 3)}`,
  albumId: `album${Math.floor(i / 3)}`,
  track: i + 1,
  duration: 200,
  addedAt: '2026-01-01T00:00:00Z',
}))
const albums = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`album${i}`, { id: `album${i}`, title: `Album ${i}`, year: i < 3 ? 2005 : 2015 }]))
const lib = buildLibrary({
  tracks,
  albums,
  genreOf: (id) => Number(id.slice(5)) < 4 ? ['Metalcore', 'Metal'] : ['Rock'],
  plays: [],
  now,
})

describe('Ask mix recipes', () => {
  test('keeps the genre while applying a follow-up and reports unsupported words', () => {
    const initial = refineRecipe('heavy metalcore set', lib)
    assert.deepEqual(initial.recipe.genres, ['metalcore'])
    assert.equal(initial.recipe.heavy, true)
    assert.deepEqual(initial.unknown, [])
    const odd = refineRecipe('metalcore with kazoos', lib)
    assert.deepEqual(odd.unknown, ['kazoos'])
    const next = refineRecipe('focus on the 2000s and more artist variety', lib, initial.recipe)
    assert.deepEqual(next.recipe.genres, ['metalcore'])
    assert.equal(next.recipe.decade, 2000)
    assert.equal(next.recipe.variety, true)
    assert.deepEqual(next.unknown, [])
    assert.equal(matchingTracks(next.recipe, lib).length, 9)
  })

  test('matches only available songs and supports removing a constraint', () => {
    const base = newRecipe('Original', { title: 'Original', ids: ['t0', 't12'] })
    const recipe = refineRecipe('metalcore 2010s', lib, base).recipe
    assert.equal(matchingTracks(recipe, lib).length, 0)
    const decade = recipeLabels(recipe, lib).find((label) => label.kind === 'decade')
    assert.ok(decade)
    assert.deepEqual(matchingTracks(removeConstraint(recipe, decade), lib).map((t) => t.id), ['t0'])
    assert.equal(recipe.decade, 2010)
  })

  test('excludes artists and starts a fresh recipe on request', () => {
    const first = refineRecipe('metalcore', lib).recipe
    const next = refineRecipe('without Artist 0', lib, first).recipe
    assert.ok(matchingTracks(next, lib).every((t) => t.artistId !== 'a0'))
    const reset = refineRecipe('new mix rock', lib, next).recipe
    assert.deepEqual(reset.genres, ['rock'])
    assert.deepEqual(reset.excludedArtists, [])
  })

  test('does not silently treat an unsupported genre exclusion as an inclusion', () => {
    const parsed = refineRecipe('dont play metalcore', lib)
    assert.equal(parsed.changed, false)
    assert.deepEqual(parsed.recipe.genres, [])
    assert.ok(parsed.unknown.includes('metalcore'))
  })

  test('regeneration prioritizes new tracks, and variety spreads artists', () => {
    const pool = matchingTracks(refineRecipe('metalcore', lib).recipe, lib)
    const first = pickMix(pool, [], true, seeded(2))
    const next = pickMix(pool, first.map((t) => t.id), false, seeded(4))
    const freshCount = pool.length - first.length
    assert.equal(next.filter((t) => !first.some((old) => old.id === t.id)).length, freshCount)
    assert.equal(new Set(first.map((t) => t.artistId)).size, 4)
  })

  test('suggestions are grounded in the library and refresh when alternatives exist', () => {
    const first = suggestions(lib, true, seeded(1))
    const next = suggestions(lib, true, seeded(1), 1)
    assert.ok(suggestions(lib, false, seeded(1)).includes('Songs I have never played'))
    assert.ok(!first.some((idea) => idea.includes('rain')))
    assert.ok(!first.includes('Songs I liked'))
    assert.ok(next.some((idea) => !first.includes(idea)))
    for (const idea of suggestions(lib, false, seeded(1))) {
      const parsed = refineRecipe(idea, lib)
      assert.equal(parsed.changed, true, idea)
      assert.deepEqual(parsed.unknown, [], idea)
      assert.ok(matchingTracks(parsed.recipe, lib).length > 0, idea)
    }
  })
})

/* ── Closer to what was asked (Dec 2026) ───────────── */

describe('Ask mixes stay close to the request', () => {
  // 4 artists × 8 songs each of: real metalcore, deathcore-leaning metalcore, melodic metalcore,
  // pop punk albums that list metalcore third, and an interlude-heavy album
  const shapes: [string, string[]][] = [
    ['core', ['Metalcore', 'Post-Hardcore']],
    ['heavy', ['Metalcore', 'Deathcore', 'Djent']],
    ['melodic', ['Melodic Metalcore']],
    ['poppunk', ['Pop Punk', 'Emo', 'Metalcore']],
    ['rock', ['Rock']],
  ]
  const ts: Parameters<typeof buildLibrary>[0]['tracks'] extends Iterable<infer T> ? T[] : never = []
  const als: Record<string, { id: string; title: string; year: number }> = {}
  const gen: Record<string, string[]> = {}
  for (const [kind, genres] of shapes)
    for (let a = 0; a < 4; a++) {
      const albumId = `${kind}${a}`
      als[albumId] = { id: albumId, title: albumId, year: 2012 }
      gen[albumId] = genres
      for (let n = 0; n < 8; n++) ts.push({ id: `${albumId}.${n}`, title: `${albumId} ${n}`, artist: `${kind} band ${a}`, artistId: `${kind}-${a}`, albumId, track: n + 1, duration: n === 0 ? 75 : 230, addedAt: '2026-01-01T00:00:00Z' })
    }
  const big = buildLibrary({ tracks: ts, albums: als, genreOf: (id) => gen[id] ?? [], plays: [], now })
  const kindOf = (id: string) => id.replace(/\d.*$/, '')

  test('songs under three minutes are never picked, but stay known by id', () => {
    assert.equal(big.shortCount, 20)
    assert.ok(big.tracks.every((t) => t.duration >= 180))
    assert.ok(big.byId.get('core0.0'))
  })

  test('metalcore: real metalcore albums (and sub-genres), not albums that list it third', () => {
    const pool = matchingTracks(refineRecipe('metalcore', big).recipe, big)
    const kinds = new Set(pool.map((t) => kindOf(t.id)))
    assert.deepEqual([...kinds].sort(), ['core', 'heavy', 'melodic'])
  })

  test('heavy metalcore leans to the heaviest of it', () => {
    const recipe = refineRecipe('heavy metalcore set', big).recipe
    const pool = matchingTracks(recipe, big)
    assert.ok(pool.length >= 6)
    assert.ok(pool.every((t) => kindOf(t.id) !== 'poppunk'), pool.map((t) => t.id).join(' '))
    assert.ok(pool.some((t) => kindOf(t.id) === 'heavy'))
    for (let s = 1; s <= 10; s++) {
      const picked = pickMix(pool, [], false, seeded(s), recipeScore(recipe, big))
      const heavyN = picked.filter((t) => kindOf(t.id) === 'heavy').length
      assert.ok(heavyN >= picked.length / 2, `seed ${s}: ${heavyN} of ${picked.length}`)
    }
  })

  test('a weak match still counts when nothing closer exists', () => {
    const pool = matchingTracks(refineRecipe('emo', big).recipe, big)
    assert.ok(pool.length > 0 && pool.every((t) => kindOf(t.id) === 'poppunk'))
  })
})
