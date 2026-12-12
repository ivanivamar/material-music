// Edit song / album info: lib/metaEdit.ts (and songArtists with an edited list). Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyAlbumEdit, applyTrackEdit, carryEdits, albumTagPatch, restoreAlbum, restoreTrack, slug, trackCredits } from '../src/lib/metaEdit.ts'
import { songArtists } from '../src/lib/songArtists.ts'
import type { Catalogue, Track } from '../src/state/library.ts'

const track = (id: string, title: string, artist: string, albumId: string, artistId: string, n: number): Track =>
  ({ id, title, artist, albumId, artistId, disc: 1, track: n, flac: { id: `f${id}`, size: 1 }, addedAt: '2026-01-01' }) as Track

function lib(): Catalogue {
  return {
    version: 1,
    updatedAt: null,
    artists: {
      'night-tide': { id: 'night-tide', name: 'Night Tide', addedAt: '' },
      'kiri-no-oto': { id: 'kiri-no-oto', name: 'Kiri no Oto', addedAt: '' },
      'night-tide-kiri-no-oto': { id: 'night-tide-kiri-no-oto', name: 'Night Tide, Kiri no Oto', addedAt: '' },
    },
    albums: {
      'night-tide--shore': { id: 'night-tide--shore', title: 'Shore', artistId: 'night-tide', artist: 'Night Tide', addedAt: '', year: 2024, date: '2024-05-01', cover: null },
      'night-tide-kiri-no-oto--fog': { id: 'night-tide-kiri-no-oto--fog', title: 'Fog', artistId: 'night-tide-kiri-no-oto', artist: 'Night Tide, Kiri no Oto', addedAt: '', cover: null },
    },
    tracks: {
      t1: track('t1', 'Shore Lights', 'Night Tide', 'night-tide--shore', 'night-tide', 1),
      t2: track('t2', 'Undertow', 'Night Tide feat. Mira Vell', 'night-tide--shore', 'night-tide', 2),
      f1: track('f1', 'Fog I', 'Night Tide, Kiri no Oto', 'night-tide-kiri-no-oto--fog', 'night-tide-kiri-no-oto', 1),
      f2: track('f2', 'Fog II', 'Kiri no Oto', 'night-tide-kiri-no-oto--fog', 'night-tide-kiri-no-oto', 2),
    },
  }
}

test('song: title, several artists (one not in the library), numbers', () => {
  const c = lib()
  const f = applyTrackEdit(c, 't1', {
    title: ' Shore Lights (Live) ',
    artists: [{ name: 'Kiri no Oto', id: 'kiri-no-oto' }, { name: 'Night Tide', id: 'night-tide' }, { name: 'Mira Vell' }],
    track: 7,
    disc: 2,
  })
  const t = c.tracks.t1
  assert.deepEqual(f.sort(), ['artist', 'disc', 'title', 'track'])
  assert.equal(t.title, 'Shore Lights (Live)')
  assert.equal(t.artist, 'Kiri no Oto, Night Tide, Mira Vell')
  assert.equal(t.artistId, 'kiri-no-oto')
  assert.equal(t.artists?.length, 3)
  assert.deepEqual(t.edited, ['artist', 'disc', 'title', 'track'])
  // the picker shows the list as set, main first; Mira Vell isn't a library artist
  assert.deepEqual(songArtists(t, c).map((a) => `${a.name}${a.id ? '' : '?'}`), ['Kiri no Oto', 'Night Tide', 'Mira Vell?'])
})

test('song: nothing changed → no fields, no edited mark', () => {
  const c = lib()
  assert.deepEqual(applyTrackEdit(c, 't1', { title: 'Shore Lights', artists: [{ name: 'Night Tide', id: 'night-tide' }], track: 1, disc: 1 }), [])
  assert.equal(c.tracks.t1.edited, undefined)
  assert.equal(c.tracks.t1.artists, undefined)
})

test('song: one library artist needs no list', () => {
  const c = lib()
  applyTrackEdit(c, 't2', { artists: [{ name: 'Night Tide', id: 'night-tide' }] })
  assert.equal(c.tracks.t2.artist, 'Night Tide')
  assert.equal(c.tracks.t2.artists, undefined)
  assert.deepEqual(c.tracks.t2.edited, ['artist'])
})

test('song: duplicate picks are dropped', () => {
  const c = lib()
  applyTrackEdit(c, 't1', { artists: [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Night Tide', id: 'night-tide' }, { name: 'mira vell' }, { name: 'Mira Vell' }] })
  assert.equal(c.tracks.t1.artist, 'Night Tide, mira vell')
})

test('song undo puts back only the edited fields', () => {
  const c = lib()
  const before = structuredClone(c.tracks.t1)
  const f = applyTrackEdit(c, 't1', { title: 'X', artists: [{ name: 'Kiri no Oto', id: 'kiri-no-oto' }, { name: 'Night Tide', id: 'night-tide' }] })
  c.tracks.t1.lyrics = 'fetched meanwhile'
  restoreTrack(c, before, f)
  assert.equal(c.tracks.t1.title, 'Shore Lights')
  assert.equal(c.tracks.t1.artist, 'Night Tide')
  assert.equal(c.tracks.t1.artistId, 'night-tide')
  assert.equal(c.tracks.t1.artists, undefined)
  assert.equal(c.tracks.t1.edited, undefined)
  assert.equal(c.tracks.t1.lyrics, 'fetched meanwhile')
})

test('album: a collab "A, B" becomes two album artists; its songs follow', () => {
  const c = lib()
  const r = applyAlbumEdit(c, 'night-tide-kiri-no-oto--fog', { artists: [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Kiri no Oto', id: 'kiri-no-oto' }], retagSongs: true })
  const a = c.albums['night-tide-kiri-no-oto--fog']
  assert.deepEqual(r.fields, ['artist'])
  assert.equal(a.artistId, 'night-tide')
  assert.equal(a.artist, 'Night Tide, Kiri no Oto')
  assert.deepEqual(a.artists?.map((x) => x.id), ['night-tide', 'kiri-no-oto'])
  // Fog I was credited to the album artist → follows; Fog II (Kiri no Oto alone) keeps its credit
  assert.deepEqual(r.retagged, ['f1'])
  assert.deepEqual(c.tracks.f1.artists?.map((x) => x.id), ['night-tide', 'kiri-no-oto'])
  assert.equal(c.tracks.f2.artist, 'Kiri no Oto')
  // Fog II's main artist was the old combined artist: now its own artist
  assert.equal(c.tracks.f2.artistId, 'kiri-no-oto')
  assert.deepEqual(songArtists(c.tracks.f1, c).map((x) => x.name), ['Night Tide', 'Kiri no Oto'])
})

test('album: without retag the songs keep their credits', () => {
  const c = lib()
  const r = applyAlbumEdit(c, 'night-tide-kiri-no-oto--fog', { artists: [{ name: 'Kiri no Oto', id: 'kiri-no-oto' }], retagSongs: false })
  assert.deepEqual(r.retagged, [])
  assert.equal(c.tracks.f1.artist, 'Night Tide, Kiri no Oto')
  assert.equal(c.albums['night-tide-kiri-no-oto--fog'].artists, undefined)
})

test('album: a new name becomes a library artist; title and year', () => {
  const c = lib()
  const r = applyAlbumEdit(c, 'night-tide--shore', { title: 'Shore (Deluxe)', year: 2025, artists: [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Mira Vell' }] }, '2026-12-12T00:00:00Z')
  const a = c.albums['night-tide--shore']
  assert.deepEqual(r.created, ['mira-vell'])
  assert.equal(c.artists['mira-vell'].name, 'Mira Vell')
  assert.equal(a.title, 'Shore (Deluxe)')
  assert.equal(a.year, 2025)
  assert.equal(a.date, undefined) // 2024-05-01 no longer holds
  assert.deepEqual(a.edited, ['artist', 'title', 'year'])
  // an existing name (folded) isn't created twice
  const r2 = applyAlbumEdit(c, 'night-tide-kiri-no-oto--fog', { artists: [{ name: 'MIRA VELL' }] })
  assert.deepEqual(r2.created, [])
  assert.equal(c.albums['night-tide-kiri-no-oto--fog'].artistId, 'mira-vell')
})

test('album undo restores the album and the songs that followed', () => {
  const c = lib()
  const id = 'night-tide-kiri-no-oto--fog'
  const before = structuredClone(c.albums[id])
  const tracks = Object.values(c.tracks).filter((t) => t.albumId === id).map((t) => structuredClone(t))
  const r = applyAlbumEdit(c, id, { artists: [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Kiri no Oto', id: 'kiri-no-oto' }], year: 2020, retagSongs: true })
  restoreAlbum(c, before, r.fields, tracks)
  assert.deepEqual(c.albums[id], before)
  assert.deepEqual(c.tracks.f1, tracks[0])
  assert.deepEqual(c.tracks.f2, tracks[1])
})

test('importer / Upload keep the edits (carryEdits, albumTagPatch)', () => {
  const c = lib()
  applyTrackEdit(c, 't2', { title: 'Undertow', artists: [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Mira Vell' }], track: 9 })
  applyAlbumEdit(c, 'night-tide--shore', { year: 2023, artists: [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Kiri no Oto', id: 'kiri-no-oto' }] })
  const album = c.albums['night-tide--shore']
  // the same file processed again (tags as before)
  const fromTags = track('t2', 'Undertow', 'Night Tide feat. Mira Vell', 'night-tide--shore', 'night-tide', 2)
  const kept = carryEdits(c.tracks.t2, fromTags, album, 'Night Tide')
  assert.equal(kept.track, 9)
  assert.equal(kept.artist, 'Night Tide, Mira Vell')
  assert.equal(kept.artists?.length, 2)
  assert.deepEqual(kept.edited, ['artist', 'track'])
  // a new song by the album artist on that album follows the album's artists
  const fresh = carryEdits(undefined, track('t3', 'New', 'Night Tide', 'night-tide--shore', 'night-tide', 3), album, 'Night Tide')
  assert.equal(fresh.artist, 'Night Tide, Kiri no Oto')
  assert.equal(fresh.artists?.length, 2)
  // a new feat. song keeps its own credit
  const feat = carryEdits(undefined, track('t4', 'Feat', 'Night Tide feat. X', 'night-tide--shore', 'night-tide', 4), album, 'Night Tide')
  assert.equal(feat.artist, 'Night Tide feat. X')
  // the year edited in the app wins over the tag; genre still comes from the tag
  assert.deepEqual(albumTagPatch(album, { year: 2024, date: '2024-05-01', genre: 'Ambient' }), { genre: 'Ambient' })
})

test('slug matches the importer', () => {
  assert.equal(slug('Mira Vell'), 'mira-vell')
  assert.equal(slug('Beyoncé'), 'beyonce')
  assert.match(slug('宇多田ヒカル'), /^u-[0-9a-f]{8}$/)
})

test('credits of an unedited song', () => {
  const c = lib()
  assert.deepEqual(trackCredits(c.tracks.t1, c), [{ name: 'Night Tide', id: 'night-tide' }])
  assert.deepEqual(trackCredits(c.tracks.t2, c), [{ name: 'Night Tide', id: 'night-tide' }, { name: 'Mira Vell' }])
  // a collab album's song: the pieces (the combined "A, B" artist left out)
  assert.deepEqual(trackCredits(c.tracks.f1, c).map((a) => a.id), ['night-tide', 'kiri-no-oto'])
  // a song by one artist on a collab album links that artist, not the album's combined one
  assert.deepEqual(trackCredits(c.tracks.f2, c), [{ name: 'Kiri no Oto', id: 'kiri-no-oto' }])
})
