import { foldKey, genreFamily, genreFit, genreTiers, isForgotten, isLiked, isNever, isNew, orderForFlow, spreadArtists, type DjLibrary, type DjTrack, type Rng } from '../dj/engine.ts'

export interface MixRecipe {
  title: string
  source?: { title: string; ids: string[] }
  genres: string[]
  artists: string[]
  excludedArtists: string[]
  decade: number | null
  history: 'never' | 'forgotten' | null
  added: boolean
  liked: boolean
  tempo: 'calm' | 'lively' | null
  /** "heavy", "brutal", "aggressive": the heavier songs of the match (by their genre tags and tempo) */
  heavy?: boolean
  variety: boolean
}

export function newRecipe(title: string, source?: MixRecipe['source']): MixRecipe {
  return { title, source, genres: [], artists: [], excludedArtists: [], decade: null, history: null, added: false, liked: false, tempo: null, variety: false }
}

/** Apply only things we can check against library metadata; leave unknown words visible to the user. */
export function refineRecipe(text: string, lib: DjLibrary, previous?: MixRecipe): { recipe: MixRecipe; unknown: string[]; changed: boolean } {
  const q = foldKey(text).replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const reset = /\b(?:new|start over|start a new)\s+mix\b/.test(q)
  const recipe = previous && !reset ? { ...previous, genres: [...previous.genres], artists: [...previous.artists], excludedArtists: [...previous.excludedArtists] } : newRecipe(text)
  let rest = ` ${q} `
  if (reset) rest = rest.replace(/\b(?:new|start over|start a new)\s+mix\b/, ' ')
  let changed = false
  const take = (pattern: RegExp, apply: (match: RegExpMatchArray) => void) => {
    const match = rest.match(pattern)
    if (!match) return
    apply(match)
    rest = rest.replace(pattern, ' ')
    changed = true
  }
  // Longest names first, with word boundaries, so "metal" doesn't match "metalcore".
  const names = [
    ...lib.genres.map((g) => ({ name: g.name, key: g.key, type: 'genre' as const })),
    ...[...new Map(lib.tracks.map((t) => [t.artistId, t])).values()].map((t) => ({ name: t.artist, key: t.artistId, type: 'artist' as const })),
  ].filter((n) => n.name.length > 2).sort((a, b) => b.name.length - a.name.length)
  const genres: string[] = []
  const artists: string[] = []
  for (const n of names) {
    const name = foldKey(n.name).replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!name) continue
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = new RegExp(`(^|\\s)((?:less|no more|exclude|without|not|dont play)\\s+)?${escaped}(?=\\s|$)`)
    const match = rest.match(pattern)
    if (!match) continue
    rest = rest.replace(pattern, ' ')
    if (n.type === 'artist') {
      changed = true
      if (match[2]) recipe.excludedArtists = [...new Set([...recipe.excludedArtists, n.key])]
      else artists.push(n.key)
    } else if (match[2]) {
      rest += ` without ${name} `
    } else {
      changed = true
      genres.push(n.key)
    }
  }
  if (genres.length) recipe.genres = genres
  if (artists.length) {
    recipe.artists = artists
    recipe.excludedArtists = recipe.excludedArtists.filter((id) => !artists.includes(id))
  }
  take(/\b(?:19|20)\d0s?\b/, (m) => { recipe.decade = Number(m[0].slice(0, 4)) })
  take(/\b(?:never played|never heard|not played yet|havent played|havent heard|unplayed)\b/, () => { recipe.history = 'never' })
  take(/\b(?:forgotten|forgot|not played in a while|havent played in a while|a while|long time|used to|not played lately|havent played lately)\b/, () => { recipe.history = 'forgotten' })
  take(/\b(?:newly added|recently added|added recently|new songs|added|this month)\b/, () => { recipe.added = true })
  take(/\b(?:liked|favourite|favorite|favorites|favourites|love)\b/, () => { recipe.liked = true })
  take(/\b(?:calm|calmer|quiet|slow|slower|soft|softer|chill|gentle|mellow)\b/, () => { recipe.tempo = 'calm' })
  take(/\b(?:lively|upbeat|fast|faster|more energy|energy)\b/, () => { recipe.tempo = 'lively' })
  // after the genre names, so "heavy metal" stays a genre
  take(/\b(?:heavy|heavier|heaviest|brutal|aggressive|crushing|intense|hard hitting|harder|angry|filthy)\b/, () => { recipe.heavy = true })
  take(/\b(?:more variety|fewer repeats|less repetition|fewer songs from the same artist|more artist variety)\b/, () => { recipe.variety = true })
  take(/\b(?:another one like it|another one|regenerate|try again|shuffle)\b/, () => {})

  const filler = new Set('a an and but the i me my have want would like some play make give put on songs song music mix of from by in with for please focus only more start over another one it this that to can you set sets playlist queue tracks something stuff just really very'.split(' '))
  const unknown = rest.trim().split(/\s+/).filter((word) => word && !filler.has(word))
  return { recipe, unknown: [...new Set(unknown)], changed }
}

export interface RecipeLabel {
  kind: 'source' | 'genre' | 'artist' | 'excludedArtist' | 'decade' | 'history' | 'added' | 'liked' | 'tempo' | 'heavy' | 'variety'
  text: string
  value?: string
}

export function recipeLabels(recipe: MixRecipe, lib: DjLibrary): RecipeLabel[] {
  const labels: RecipeLabel[] = recipe.source ? [{ kind: 'source', text: `From ${recipe.source.title}` }] : []
  labels.push(...recipe.genres.map((key): RecipeLabel => ({ kind: 'genre', text: lib.genreByKey.get(key)?.name ?? key, value: key })))
  const artistName = (id: string) => lib.tracks.find((t) => t.artistId === id)?.artist ?? id
  labels.push(...recipe.artists.map((id): RecipeLabel => ({ kind: 'artist', text: artistName(id), value: id })))
  labels.push(...recipe.excludedArtists.map((id): RecipeLabel => ({ kind: 'excludedArtist', text: `Without ${artistName(id)}`, value: id })))
  if (recipe.decade !== null) labels.push({ kind: 'decade', text: `${recipe.decade}s` })
  if (recipe.history) labels.push({ kind: 'history', text: recipe.history === 'never' ? 'Never played' : 'Not played in six months' })
  if (recipe.added) labels.push({ kind: 'added', text: 'Added in the last month' })
  if (recipe.liked) labels.push({ kind: 'liked', text: 'Liked' })
  if (recipe.tempo) labels.push({ kind: 'tempo', text: recipe.tempo === 'calm' ? 'Below 105 BPM' : 'Above 118 BPM' })
  if (recipe.heavy) labels.push({ kind: 'heavy', text: 'Heavier songs' })
  if (recipe.variety) labels.push({ kind: 'variety', text: 'More artist variety' })
  return labels
}

export function removeConstraint(recipe: MixRecipe, label: RecipeLabel): MixRecipe {
  const next = { ...recipe }
  switch (label.kind) {
    case 'source': next.source = undefined; break
    case 'genre': next.genres = next.genres.filter((key) => key !== label.value); break
    case 'artist': next.artists = next.artists.filter((id) => id !== label.value); break
    case 'excludedArtist': next.excludedArtists = next.excludedArtists.filter((id) => id !== label.value); break
    case 'decade': next.decade = null; break
    case 'history': next.history = null; break
    case 'added': next.added = false; break
    case 'liked': next.liked = false; break
    case 'tempo': next.tempo = null; break
    case 'heavy': next.heavy = false; break
    case 'variety': next.variety = false; break
  }
  return next
}

/* ── How heavy a song is (from its genre tags; tempo as a hint) ── */

const HEAVY: [RegExp, number][] = [
  [/deathcore|death metal|black metal|grind|slam|beatdown|mathcore|brutal|war metal|blackened/, 1.3],
  [/djent|thrash|sludge|groove metal|nu ?metal|industrial metal|metallic hardcore|crossover/, 1],
  [/^hardcore$|hardcore punk|powerviolence|metalcore|^metal$|heavy metal|speed metal|doom/, 0.7],
  [/industrial|hard rock|post metal|progressive metal/, 0.4],
  [/pop|easycore|acoustic|ballad|soft rock|lo ?fi|ambient|singer songwriter/, -1.2],
  [/emo|alternative rock|indie|electronic|synth|dance/, -0.5],
  [/post hardcore|symphonic|power metal/, -0.4],
]
/** qualifiers that stack on top of the genre ("melodic metalcore" is lighter than "metalcore") */
const LIGHTER: [RegExp, number][] = [
  [/melodic|atmospheric|progressive|alternative/, -0.5],
  [/brutal|technical|blackened/, 0.3],
]
const RANK = [1, 0.6, 0.35, 0.25, 0.2]

/** Roughly −1.2 (pop punk, ballads) … 1.3 (deathcore, death metal). 0 = no idea / neutral. */
export function heaviness(t: DjTrack): number {
  let s = 0
  let all = 0
  t.gkeys.forEach((k, i) => {
    const w = RANK[Math.min(i, RANK.length - 1)]
    all += w
    const hit = HEAVY.find(([re]) => re.test(k))
    let v = hit ? hit[1] : 0
    for (const [re, d] of LIGHTER) if (re.test(k)) v += d
    s += w * v
  })
  let h = all ? s / all : 0
  if (t.bpm) h += t.bpm >= 150 ? 0.25 : t.bpm < 100 ? -0.25 : 0
  return h
}

/** The genre keys a recipe asks for, with their sub-genres ("metalcore" → also "melodic metalcore"). */
const recipeGenres = (recipe: MixRecipe, lib: DjLibrary) => (recipe.genres.length ? genreFamily(lib, recipe.genres) : [])

/**
 * The songs that match every constraint, closest first in spirit: with genres asked for, only songs
 * that are mostly those genres when there are enough of them (an album tagged "Pop Punk, Emo,
 * Metalcore" isn't a metalcore album); with "heavy", the heavier part of the match.
 */
export function matchingTracks(recipe: MixRecipe, lib: DjLibrary): DjTrack[] {
  let pool = constraintMatches(recipe, lib)
  const genres = recipeGenres(recipe, lib)
  if (genres.length) {
    const { strong, weak } = genreTiers(pool, genres)
    pool = strong.length >= 6 ? strong : [...strong, ...weak]
  }
  if (recipe.heavy) {
    if (!genres.length) pool = pool.filter((t) => heaviness(t) >= 0.5)
    else {
      // inside a genre: drop the clearly lighter songs, and keep the heavier part of a big match
      const notLight = pool.filter((t) => heaviness(t) > -0.2)
      if (notLight.length >= 6) pool = notLight
      if (pool.length >= 15) {
        const sorted = [...pool].sort((a, b) => heaviness(b) - heaviness(a))
        const cut = heaviness(sorted[Math.floor(sorted.length * 0.6) - 1])
        pool = pool.filter((t) => heaviness(t) >= cut)
      }
    }
  }
  return pool
}

/** How well a song fits the recipe beyond its yes/no constraints (closest genre, heaviest): picking order. */
export function recipeScore(recipe: MixRecipe, lib: DjLibrary): (t: DjTrack) => number {
  const genres = new Set(recipeGenres(recipe, lib))
  return (t) => (genres.size ? 0.3 + genreFit(t, genres) : 1) * (recipe.heavy ? Math.exp(0.8 * heaviness(t)) : 1)
}

function constraintMatches(recipe: MixRecipe, lib: DjLibrary): DjTrack[] {
  const source = recipe.source && new Set(recipe.source.ids)
  const genres = recipeGenres(recipe, lib)
  return lib.tracks.filter((t) =>
    (!source || source.has(t.id)) &&
    (!genres.length || t.gkeys.some((key) => genres.includes(key))) &&
    (!recipe.artists.length || recipe.artists.includes(t.artistId)) &&
    !recipe.excludedArtists.includes(t.artistId) &&
    (recipe.decade === null || (t.year !== null && t.year >= recipe.decade && t.year < recipe.decade + 10)) &&
    (!recipe.history || (recipe.history === 'never' ? isNever(t) : isForgotten(t, lib.now))) &&
    (!recipe.added || isNew(t, lib.now)) &&
    (!recipe.liked || isLiked(t)) &&
    (!recipe.tempo || (t.bpm !== null && (recipe.tempo === 'calm' ? t.bpm < 105 : t.bpm > 118))),
  )
}

export function pickMix(pool: DjTrack[], previousIds: string[], variety: boolean, rng: Rng, score?: (t: DjTrack) => number): DjTrack[] {
  const previous = new Set(previousIds)
  // closest fit first (with some chance, so "another one" differs); no score: a plain shuffle
  const shuffle = (tracks: DjTrack[]) => {
    if (score) return tracks.map((t) => ({ t, s: score(t) * (0.6 + 0.8 * rng()) })).sort((a, b) => b.s - a.s).map((x) => x.t)
    const result = tracks.slice()
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[result[i], result[j]] = [result[j], result[i]]
    }
    return result
  }
  const size = 6 + Math.floor(rng() * 4)
  const ranked = [false, true].flatMap((old) => [false, true].flatMap((penalty) => shuffle(pool.filter((t) => previous.has(t.id) === old && t.penalty === penalty))))
  const selected: DjTrack[] = []
  if (variety) {
    const artists = new Set<string>()
    for (const t of ranked) {
      if (!artists.has(t.artistId)) {
        selected.push(t)
        artists.add(t.artistId)
        if (selected.length === size) break
      }
    }
  }
  for (const t of ranked) {
    if (selected.length >= size) break
    if (!selected.includes(t)) selected.push(t)
  }
  return orderForFlow(spreadArtists(selected), rng)
}

export function suggestions(lib: DjLibrary | null, current: boolean, rng: Rng, rotation = 0): string[] {
  if (!lib) return []
  const choices: string[] = []
  for (const genre of lib.genres) {
    if (genre.count >= 2) choices.push(`Make a ${genre.name} mix`)
  }
  if (lib.tracks.some(isNever)) choices.push('Songs I have never played')
  if (lib.tracks.some((t) => isForgotten(t, lib.now))) choices.push('Songs I have not played in a while')
  if (lib.tracks.some((t) => isNew(t, lib.now))) choices.push('Songs I added recently')
  if (lib.tracks.some(isLiked)) choices.push('Songs I liked')
  if (current) choices.push('More like this song next', 'Stop after this album')
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  if (!choices.length) return []
  const offset = rotation % choices.length
  return [...choices.slice(offset), ...choices.slice(0, offset)].slice(0, 4)
}
