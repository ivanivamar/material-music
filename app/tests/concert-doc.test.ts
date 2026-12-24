// Concerts: the synced doc and a show's artists (state/concertDoc.ts). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyDoc, mergeDocs, normalise, prune, resolveArtists, type ConcertsDoc, type ManualShow } from '../src/state/concertDoc.ts'
import type { Catalogue } from '../src/state/library.ts'

const lib = {
  artists: {
    bib: { id: 'bib', name: 'Beast In Black', addedAt: '' },
    beyonce: { id: 'beyonce', name: 'Beyoncé', deezerId: 145, addedAt: '' },
    sym: { id: 'sym', name: '!!!', addedAt: '' },
  },
  albums: {},
  tracks: {},
} as unknown as Catalogue
const show = (id: string, date = '2999-01-01'): ManualShow => ({ id, artists: [{ id: 'bib', name: 'Beast In Black' }], date, venue: 'V', city: 'C' })

test('an old show with one artistId is read as a list', () => {
  const d = normalise({ manual: { m1: [{ id: 'm1', artistId: 'bib', date: '2999-01-01', venue: 'V', city: 'C' }, 5] } } as unknown as ConcertsDoc)
  assert.deepEqual(d.manual.m1, [{ id: 'm1', date: '2999-01-01', venue: 'V', city: 'C', artists: [{ id: 'bib', name: '' }] }, 5])
  assert.deepEqual(resolveArtists(lib, d.manual.m1[0]!.artists), [{ id: 'bib', name: 'Beast In Black' }])
})

test('broken entries are dropped, deletions kept', () => {
  const d = normalise({ home: 'x', radius: [30, 1], manual: { a: null, b: [null, 7], c: [{}, 1] } } as unknown as ConcertsDoc)
  assert.deepEqual(d, { ...emptyDoc(), manual: { b: [null, 7] } })
})

test('merge: latest wins per entry, in either order', () => {
  const a: ConcertsDoc = { ...emptyDoc(), radius: [100, 9], manual: { x: [show('x'), 1], y: [show('y'), 5] } }
  const b: ConcertsDoc = { ...emptyDoc(), radius: [25, 3], manual: { x: [null, 2], z: [show('z'), 1] } }
  const want = { ...emptyDoc(), radius: [100, 9], manual: { x: [null, 2], y: [show('y'), 5], z: [show('z'), 1] } }
  assert.deepEqual(mergeDocs(a, b), want)
  assert.deepEqual(mergeDocs(b, a), want)
})

test('prune drops long past shows and old deletions', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  const d: ConcertsDoc = { ...emptyDoc(), manual: { old: [show('old', '2026-11-01'), 1], recent: [show('recent', '2026-12-10'), 1], gone: [null, now - 61 * 86_400_000], del: [null, now - 1000] } }
  assert.deepEqual(Object.keys(prune(d, now).manual).sort(), ['del', 'recent'])
})

test('artists: outside the library, joining it later, leaving it', () => {
  assert.deepEqual(resolveArtists(lib, [{ name: 'Lordi', dz: 7, img: 'u' }]), [{ name: 'Lordi', dz: 7, img: 'u' }])
  assert.deepEqual(resolveArtists(lib, [{ name: 'beyonce' }]), [{ id: 'beyonce', name: 'Beyoncé' }])
  assert.deepEqual(resolveArtists(lib, [{ name: 'Queen B', dz: 145 }]), [{ id: 'beyonce', name: 'Beyoncé' }])
  assert.equal(resolveArtists(lib, [{ id: 'left', name: 'Left Band' }])[0].name, 'Left Band')
  assert.deepEqual(resolveArtists(lib, [{ id: 'left', name: '' }]), [])
})

test('artists: no doubles, bill order kept, symbols never match each other', () => {
  const r = resolveArtists(lib, [{ name: 'Lordi' }, { id: 'bib', name: 'x' }, { name: 'Beast in Black' }, { name: 'lordi' }, { name: '???' }])
  assert.deepEqual(r.map((a) => a.name), ['Lordi', 'Beast In Black', '???'])
})
