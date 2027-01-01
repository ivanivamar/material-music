// The popup of an artist who isn't in the library: releases by type, lib/discography.ts. Run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byType, isLiveTitle, kindWord } from '../src/lib/discography.ts'

test('live is read from the title', () => {
  for (const t of ['Low Water (Live)', 'Low Water [Recorded Live in Paris]', 'Live at the Harbour', 'Low Water - Live', 'Live', 'Live!', 'Live 2019', 'MTV Unplugged', 'En Vivo', 'Night Tide in Concert', '武道館ライブ']) assert.ok(isLiveTitle(t), t)
  for (const t of ['Live Through This', 'Long Live', 'Alive', 'Live Forever', 'Deliver', 'Olive', 'ドライブ']) assert.ok(!isLiveTitle(t), t)
})

test('one row per type, newest first, no empty rows, nothing twice or lost', () => {
  const a = (id: number, t: string, type: 'album' | 'ep' | 'single' | 'compile', date: string) => ({ id, t, type, date, cover: null })
  const all = [a(1, 'One', 'album', '2019-01-01'), a(2, 'Two', 'album', '2024-01-01'), a(3, 'Two (Live)', 'album', '2020-01-01'), a(4, 'Song (Live)', 'single', '2025-01-01'), a(5, 'Song', 'single', '2023-01-01'), a(6, 'Best of', 'compile', '2022-01-01')]
  const rows = byType(all)
  assert.deepEqual(rows.map((r) => [r.title, r.list.map((x) => x.id)]), [['Albums', [2, 1]], ['Singles', [5]], ['Live', [4, 3]], ['Compilations', [6]]])
  assert.equal(byType([a(7, 'Odd', 'other' as 'album', '')])[0].title, 'Albums')
})

test('the word under a title', () => {
  assert.equal(kindWord({ t: 'One', type: 'ep' }), 'EP')
  assert.equal(kindWord({ t: 'One (Live)', type: 'ep' }), 'Live EP')
  assert.equal(kindWord({ t: 'One (Live)', type: 'album' }), 'Live album')
})
