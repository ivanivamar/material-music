import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { fetchBio } from '../src/lib/wikipedia.ts'

const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
})

type World = { items?: Record<string, string[]>; entity?: object; pages?: Record<string, string>; status?: number }
/** A fake Wikidata + Wikipedia; returns the hosts asked. */
function fake(w: World) {
  const hosts: string[] = []
  globalThis.fetch = (async (input: string) => {
    const u = new URL(input)
    const p = u.searchParams
    hosts.push(u.host)
    assert.equal(p.get('origin'), '*')
    let body: unknown
    if (p.get('list') === 'search') body = { query: { search: (w.items?.[p.get('srsearch')!.split(':')[1]] ?? []).map((title) => ({ title })) } }
    else if (p.get('action') === 'wbgetentities') body = { entities: { [p.get('ids')!]: w.entity ?? {} } }
    else body = { query: { pages: [{ extract: w.pages?.[u.host] ?? '', canonicalurl: `https://${u.host}/wiki/X` }] } }
    return new Response(JSON.stringify(body), { status: w.status ?? 200 })
  }) as typeof fetch
  return hosts
}
const link = (...langs: string[]) => ({ sitelinks: Object.fromEntries(langs.map((l) => [`${l}wiki`, { title: 'X' }])), descriptions: { en: { value: 'invented band' } } })

test('MusicBrainz id → English article, split in paragraphs', async () => {
  fake({ items: { 'P434=mb': ['Q1'] }, entity: link('en', 'es'), pages: { 'en.wikipedia.org': 'X ( ; ) are a band.\nSecond.\n\n' } })
  assert.deepEqual(await fetchBio({ mbid: 'mb', deezerId: 5 }), { text: ['X are a band.', 'Second.'], source: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/X', lang: 'en' })
})
test('falls back to the Deezer id, then to Spanish', async () => {
  fake({ items: { 'P2722=5': ['Q1'] }, entity: link('es'), pages: { 'es.wikipedia.org': 'Hola.' } })
  assert.equal((await fetchBio({ mbid: 'mb', deezerId: 5 }))?.lang, 'es')
})
test('no article → the Wikidata line', async () => {
  fake({ items: { 'P434=mb': ['Q1'] }, entity: link() })
  assert.deepEqual((await fetchBio({ mbid: 'mb' }))?.text, ['Invented band'])
})
test('several items with one id, or no ids: no guess', async () => {
  fake({ items: { 'P434=mb': ['Q1', 'Q2'] } })
  assert.equal(await fetchBio({ mbid: 'mb' }), null)
  const hosts = fake({})
  assert.equal(await fetchBio({}), null)
  assert.equal(hosts.length, 0)
})
test('a site that fails throws, so it isn’t saved as “nothing found”', async () => {
  fake({ status: 503 })
  await assert.rejects(fetchBio({ mbid: 'mb' }))
})
