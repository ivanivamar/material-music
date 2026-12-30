// New releases and genres as Firestore documents (lib/shards.ts). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bucket, fingerprint, joinGenreDoc, joinReleases, splitGenreDoc, splitReleases } from '../src/lib/shards.ts'
import type { GenresDoc } from '../src/state/genres.ts'
import type { ReleasesDoc } from '../src/state/releases.ts'

const many = <T,>(n: number, prefix: string, v: (i: number) => T) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, v(i)]))
const releases = {
  sweep: { at: 5, by: 'pc' },
  artists: many(300, 'mb', (i) => ({ at: i, full: 1, rel: [{ id: `r${i}`, t: 'T', a: 'A', type: 'album', date: '2026-12-01', found: 1 }] })),
  resolved: { 'dz:12': { mbid: null, at: 3 } },
  details: many(200, 'r', (i) => ({ at: i, release: null, label: 'L', tracks: [['One', 61], ['Two', null]], length: null })),
  links: { mb1: { at: 1 } },
  marks: { r1: ['seen', 1] },
  own: { r1: [null, 2] },
  remind: {},
  muted: { 'a.b/c': [true, 1] },
  unfollow: {},
  hideReissues: [false, 9],
  follow: { 'dz:12': [{ name: 'N', dz: 12, titles: ['X'] }, 4] },
  discover: {},
  dzMuted: {},
} as unknown as ReleasesDoc

/** Firestore refuses a list directly inside a list. */
const nested = (v: unknown, inList = false): boolean =>
  Array.isArray(v) ? inList || v.some((x) => nested(x, true)) : !!v && typeof v === 'object' && Object.values(v).some((x) => nested(x))

test('releases: there and back', () => {
  const s = splitReleases(releases)
  assert.deepEqual(joinReleases(s), releases)
  assert.equal(nested(s), false)
  assert.ok(Object.keys(s).length <= 33)
})

test('releases go up before what hangs on them', () => {
  const ids = Object.keys(splitReleases(releases))
  const at = (p: string) => ids.map((id, i) => (id.startsWith(p) ? i : -1)).filter((i) => i >= 0)
  assert.ok(Math.max(...at('found')) < ids.indexOf('main'))
  assert.ok(ids.indexOf('main') < Math.min(...at('details')))
})

test('one shard alone gives only its own part', () => {
  const p = joinReleases({ main: splitReleases(releases).main })
  assert.deepEqual(p.artists, {})
  assert.deepEqual(p.hideReissues, [false, 9])
  assert.equal(joinReleases({}).sweep, undefined)
})

test('genres: there and back, one album touches one doc', () => {
  const doc: GenresDoc = { albums: many(100, 'al', (i) => ({ mb: ['Rock'], mbAt: i + 1 })), artists: { x: { user: null, userAt: 3 } }, checked: { x: 7 } }
  const a = splitGenreDoc(doc)
  assert.deepEqual(joinGenreDoc(a), doc)
  const b = splitGenreDoc({ ...doc, albums: { ...doc.albums, al5: { user: ['Djent'], userAt: 9 } } })
  assert.equal(Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).length, 1)
})

test('buckets never move (what is stored depends on them)', () => {
  assert.deepEqual(['ado', 'dz:123', 'beyoncé'].map((k) => bucket(k, 16)), [5, 13, 2])
  assert.notEqual(fingerprint('a'), fingerprint('b'))
})
