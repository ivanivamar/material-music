import { foldKey, isForgotten, isLiked, isNever, isNew, orderForFlow, spreadArtists, type DjLibrary, type DjTrack, type Rng } from '../dj/engine.ts'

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
  take(/\b(?:more variety|fewer repeats|less repetition|fewer songs from the same artist|more artist variety)\b/, () => { recipe.variety = true })
  take(/\b(?:another one like it|another one|regenerate|try again|shuffle)\b/, () => {})

  const filler = new Set('a an and but the i me my have want would like some play make give put on songs song music mix of from by in with for please focus only more start over another one it this that to can you'.split(' '))
  const unknown = rest.trim().split(/\s+/).filter((word) => word && !filler.has(word))
  return { recipe, unknown: [...new Set(unknown)], changed }
}

export interface RecipeLabel {
  kind: 'source' | 'genre' | 'artist' | 'excludedArtist' | 'decade' | 'history' | 'added' | 'liked' | 'tempo' | 'variety'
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
    case 'variety': next.variety = false; break
  }
  return next
}

export function matchingTracks(recipe: MixRecipe, lib: DjLibrary): DjTrack[] {
  const source = recipe.source && new Set(recipe.source.ids)
  return lib.tracks.filter((t) =>
    (!source || source.has(t.id)) &&
    (!recipe.genres.length || t.gkeys.some((key) => recipe.genres.includes(key))) &&
    (!recipe.artists.length || recipe.artists.includes(t.artistId)) &&
    !recipe.excludedArtists.includes(t.artistId) &&
    (recipe.decade === null || (t.year !== null && t.year >= recipe.decade && t.year < recipe.decade + 10)) &&
    (!recipe.history || (recipe.history === 'never' ? isNever(t) : isForgotten(t, lib.now))) &&
    (!recipe.added || isNew(t, lib.now)) &&
    (!recipe.liked || isLiked(t)) &&
    (!recipe.tempo || (t.bpm !== null && (recipe.tempo === 'calm' ? t.bpm < 105 : t.bpm > 118))),
  )
}

export function pickMix(pool: DjTrack[], previousIds: string[], variety: boolean, rng: Rng): DjTrack[] {
  const previous = new Set(previousIds)
  const shuffle = (tracks: DjTrack[]) => {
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
