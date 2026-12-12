/**
 * The catalogue as Firestore documents — plain-JS copy of app/src/lib/catalogueDocs.ts (step 40).
 * Keep the two in step: same collections, same doc ids, same split into album / artist docs.
 *
 *   users/<uid>/library_albums/<albumId>[~n]   { key, album?, tracks?, rmAlbum?, rmTracks?, rev, u }
 *   users/<uid>/library_artists/<artistId>     { key, artist?, rmArtist?, rev, u }
 *   users/<uid>/meta/library                   { migratedAt, by, fromVersion }
 */
export const ALBUMS = 'library_albums';
export const ARTISTS = 'library_artists';
export const META = 'meta/library';
const MAX_BYTES = 300_000;
const MAX_TRACKS = 100;
const enc = new TextEncoder();
const size = (v) => enc.encode(JSON.stringify(v)).length;
/** Firestore doc id for a catalogue id ('/' isn't allowed, '' / '.' / '..' neither, '~' marks spill docs). */
export function docId(id) {
    const s = id.replace(/%/g, '%25').replace(/\//g, '%2F').replace(/~/g, '%7E');
    return s === '' || s === '.' || s === '..' ? `%${s.length}` : s;
}
const sortById = (o) => Object.keys(o ?? {}).sort();
/** Catalogue → docs, keyed by doc id. Deterministic: the same catalogue gives the same docs. */
export function split(c) {
    const groups = new Map();
    const g = (id) => {
        let x = groups.get(id);
        if (!x)
            groups.set(id, (x = { tracks: {}, rmTracks: {} }));
        return x;
    };
    for (const [id, a] of Object.entries(c.albums))
        g(id).album = a;
    for (const [id, t] of Object.entries(c.tracks))
        g(t.albumId ?? '').tracks[id] = t;
    const rm = c.removed ?? { tracks: {}, albums: {}, artists: {} };
    for (const [id, r] of Object.entries(rm.albums ?? {}))
        g(id).rmAlbum = r;
    for (const [id, r] of Object.entries(rm.tracks ?? {}))
        g(r.track?.albumId ?? '').rmTracks[id] = r;
    const albums = {};
    for (const [key, x] of groups) {
        const base = docId(key);
        const docs = [];
        let cur = { key };
        if (x.album)
            cur.album = x.album;
        if (x.rmAlbum)
            cur.rmAlbum = x.rmAlbum;
        let bytes = size(cur);
        let count = 0;
        const next = () => {
            docs.push(cur);
            cur = { key, part: docs.length };
            bytes = size(cur);
            count = 0;
        };
        const put = (field, id, v) => {
            const b = size(v) + id.length + 8;
            if (count > 0 && (bytes + b > MAX_BYTES || count >= MAX_TRACKS))
                next();
            (cur[field] ??= {})[id] = v;
            bytes += b;
            count++;
        };
        for (const id of sortById(x.tracks))
            put('tracks', id, x.tracks[id]);
        for (const id of sortById(x.rmTracks))
            put('rmTracks', id, x.rmTracks[id]);
        docs.push(cur);
        docs.forEach((d, i) => (albums[i === 0 ? base : `${base}~${i}`] = d));
    }
    const artists = {};
    const artistDoc = (id) => (artists[docId(id)] ??= { key: id });
    for (const [id, a] of Object.entries(c.artists))
        artistDoc(id).artist = a;
    for (const [id, r] of Object.entries(rm.artists ?? {}))
        artistDoc(id).rmArtist = r;
    return { albums, artists };
}
/** Docs → catalogue (gone docs are skipped). */
export function join(f, updatedAt = null) {
    const c = { version: 1, updatedAt, artists: {}, albums: {}, tracks: {}, removed: { tracks: {}, albums: {}, artists: {} } };
    const rm = c.removed;
    for (const { body: d } of Object.values(f.albums)) {
        if (d.gone)
            continue;
        if (d.album)
            c.albums[d.key] = d.album;
        if (d.rmAlbum)
            rm.albums[d.key] = d.rmAlbum;
        if (d.tracks)
            Object.assign(c.tracks, d.tracks);
        if (d.rmTracks)
            Object.assign(rm.tracks, d.rmTracks);
    }
    for (const { body: d } of Object.values(f.artists)) {
        if (d.gone)
            continue;
        if (d.artist)
            c.artists[d.key] = d.artist;
        if (d.rmArtist)
            rm.artists[d.key] = d.rmArtist;
    }
    return c;
}
/** JSON with sorted keys and no undefined (what Firestore keeps), for comparing docs. */
export function stable(v) {
    return JSON.stringify(v, (_k, x) => {
        if (x && typeof x === 'object' && !Array.isArray(x)) {
            const o = x;
            return Object.fromEntries(Object.keys(o)
                .filter((k) => o[k] !== undefined)
                .sort()
                .map((k) => [k, o[k]]));
        }
        return x;
    });
}
/** The writes that turn the docs held now (`f`) into `next`. Docs that disappear become `gone`. */
export function diff(f, next) {
    const s = split(next);
    const out = [];
    const one = (col, held, want) => {
        for (const [id, body] of Object.entries(want)) {
            const h = held[id];
            if (h && !h.body.gone && stable(h.body) === stable(body))
                continue;
            out.push({ col, id, body, expect: h?.rev ?? null });
        }
        for (const [id, h] of Object.entries(held)) {
            if (want[id] || h.body.gone)
                continue;
            out.push({ col, id, body: { key: h.body.key, gone: true }, expect: h.rev });
        }
    };
    one(ALBUMS, f.albums, s.albums);
    one(ARTISTS, f.artists, s.artists);
    return out;
}
/** Docs for a first upload (no expectations). */
export function allDocs(c) {
    const s = split(c);
    return [
        ...Object.entries(s.albums).map(([id, body]) => ({ col: ALBUMS, id, body, expect: null })),
        ...Object.entries(s.artists).map(([id, body]) => ({ col: ARTISTS, id, body, expect: null })),
    ];
}
export const newRev = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
/** Number of leaf values (each is an index entry unless exempted: firestore.indexes.json). */
export function leaves(v) {
    if (v && typeof v === 'object') {
        let n = 0;
        for (const x of Object.values(v))
            n += leaves(x);
        return n;
    }
    return 1;
}
/**
 * Group writes for one transaction / batch each. Firestore refuses a commit that is too big ("Transaction
 * too big"), counting its index entries too: ≤ `maxOps` docs, ≤ ~2 MB and ≤ `maxLeaves` field values.
 * A single doc over the limits goes alone.
 */
export function chunks(writes, maxOps = 100, maxBytes = 2_000_000, maxLeaves = 6_000) {
    const out = [];
    let cur = [];
    let bytes = 0;
    let fields = 0;
    for (const w of writes) {
        const b = size(w.body);
        const f = leaves(w.body);
        if (cur.length && (cur.length >= maxOps || bytes + b > maxBytes || fields + f > maxLeaves)) {
            out.push(cur);
            cur = [];
            bytes = 0;
            fields = 0;
        }
        cur.push(w);
        bytes += b;
        fields += f;
    }
    if (cur.length)
        out.push(cur);
    return out;
}
/** Firestore said the commit was too big. */
export const tooBig = (e) => /too big|too large|exceeds the maximum|INVALID_ARGUMENT/i.test(String(e?.message ?? e));
/** Run `fn` on `part`; if Firestore finds it too big, on each half instead (down to single docs). */
export async function halving(part, fn) {
    try {
        await fn(part);
    }
    catch (e) {
        if (part.length < 2 || !tooBig(e))
            throw e;
        const mid = Math.ceil(part.length / 2);
        await halving(part.slice(0, mid), fn);
        await halving(part.slice(mid), fn);
    }
}
