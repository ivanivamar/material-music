/**
 * An artist's description from Wikipedia, straight from the app (both sites allow it with `origin=*`).
 *
 * The article is found by id, never by name: Wikidata knows artists by MusicBrainz id (P434) and
 * Deezer id (P2722) and links to their Wikipedia articles. English first, then Spanish; an artist with
 * neither gets Wikidata's one-line description. New hosts here must also be in firebase.json's
 * connect-src.
 */

export interface Bio {
  /** paragraphs of the article's introduction */
  text: string[]
  source: 'Wikipedia' | 'Wikidata'
  url: string
  lang: 'en' | 'es'
}

const TIMEOUT_MS = 15_000
const LANGS = ['en', 'es'] as const

async function api<T>(host: string, params: Record<string, string>): Promise<T> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })
  const res = await fetch(`https://${host}/w/api.php?${q}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`${host} answered ${res.status}`)
  const j = (await res.json()) as T & { error?: { info?: string } }
  // the API reports its own errors with a 200
  if (j.error) throw new Error(j.error.info ?? `${host} refused`)
  return j
}

/** The Wikidata item with this id; null when there is none, or several (don't guess). */
async function itemWith(property: 'P434' | 'P2722', value: string): Promise<string | null> {
  const r = await api<{ query?: { search?: { title: string }[] } }>('www.wikidata.org', { action: 'query', list: 'search', srlimit: '2', srsearch: `haswbstatement:${property}=${value}` })
  const hits = r.query?.search ?? []
  return hits.length === 1 ? hits[0].title : null
}

const paragraphs = (s: string) =>
  s
    .split('\n')
    // pronunciations are dropped from the plain text and leave empty brackets behind
    .map((p) => p.replace(/\s*\([\s;,]*\)/g, '').trim())
    .filter(Boolean)

/** null = looked, and there's nothing. Throws when a site can't be reached. */
export async function fetchBio(ids: { mbid?: string | null; deezerId?: number }): Promise<Bio | null> {
  const item = (ids.mbid && (await itemWith('P434', ids.mbid))) || (ids.deezerId && (await itemWith('P2722', String(ids.deezerId)))) || null
  if (!item) return null
  const r = await api<{ entities?: Record<string, { sitelinks?: Record<string, { title: string }>; descriptions?: Record<string, { value: string }> }> }>('www.wikidata.org', {
    action: 'wbgetentities',
    ids: item,
    props: 'sitelinks|descriptions',
    sitefilter: LANGS.map((l) => `${l}wiki`).join('|'),
    languages: 'en',
  })
  const entity = r.entities?.[item]
  for (const lang of LANGS) {
    const title = entity?.sitelinks?.[`${lang}wiki`]?.title
    if (!title) continue
    const w = await api<{ query?: { pages?: { extract?: string; canonicalurl?: string }[] } }>(`${lang}.wikipedia.org`, {
      action: 'query',
      prop: 'extracts|info',
      inprop: 'url',
      exintro: '1',
      explaintext: '1',
      redirects: '1',
      titles: title,
    })
    const page = w.query?.pages?.[0]
    const text = paragraphs(page?.extract ?? '')
    if (text.length) return { text, source: 'Wikipedia', url: page?.canonicalurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`, lang }
  }
  const line = entity?.descriptions?.en?.value
  return line ? { text: [line[0].toUpperCase() + line.slice(1)], source: 'Wikidata', url: `https://www.wikidata.org/wiki/${item}`, lang: 'en' } : null
}
