/**
 * The catalogue in Firestore (step 40), for the importer. The app keeps it there since library.json
 * moved; this reads it once at the start and writes back only the album / artist docs that changed.
 *
 * Sign-in: the importer's Google token (Drive scope, from auth.js) goes to the app's
 * /api/sync/token, which answers with a Firebase custom token for the same account — the same
 * exchange the app does, so the uid (and the data) are the same.
 *
 * The first run on an account whose catalogue isn't in Firestore yet copies Drive library.json in
 * (the app does the same; whichever comes first).
 *
 * While the importer runs, the app may change the same albums (lyrics, genre, Remove…). Each write is
 * a transaction that checks nobody wrote those docs since they were read; if someone did, their
 * version is taken for everything this run didn't change itself, and the write is tried again.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, initializeFirestore, runTransaction, serverTimestamp, setDoc, terminate, writeBatch } from 'firebase/firestore';
import { ALBUMS, ARTISTS, META, allDocs, chunks, diff, halving, join, newRev, stable, tooBig } from './catalogueDocs.js';
import { API_BASE, CATALOGUE_NAME, FIREBASE_CONFIG } from './config.js';

const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const strip = ({ u: _u, rev: _rev, ...body }) => body;

async function signIn(oauth) {
  const { token: access } = await oauth.getAccessToken();
  if (!access) throw new Error('No Google access token (sign in again: delete secrets/token.json).');
  const res = await fetch(new URL('api/sync/token', API_BASE), {
    method: 'POST',
    headers: { 'X-Material-Music': '1', Authorization: `Bearer ${access}` },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.token) {
    throw new Error(
      `Cloud sign-in failed (${res.status}): ${j.message || j.error || 'no token'}.` +
        (res.status === 403 ? ' The importer’s OAuth client must be in the same Google Cloud project as the app.' : ''),
    );
  }
  const app = initializeApp(FIREBASE_CONFIG, 'material-music-import');
  const user = (await signInWithCustomToken(getAuth(app), j.token)).user;
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  return { app, db, base: `users/${user.uid}` };
}

/**
 * @param oauth  the importer's Google OAuth client (auth.js)
 * @param drive  DriveStore, to read library.json for the one-time copy
 */
export async function openCloudCatalogue(oauth, drive) {
  const { app, db, base } = await signIn(oauth);
  const ref = (path) => doc(db, `${base}/${path}`);

  /** docs as last read / written: { albums: { id: { body, rev, u } }, artists: … } */
  let frags = { albums: {}, artists: {} };
  /** the catalogue as read (and as others changed it): what this run did NOT change still equals it */
  let base0 = null;

  async function migrate() {
    const meta = (await getDoc(ref(META))).data();
    if (meta?.migratedAt) return;
    const cat = await drive.readJson(CATALOGUE_NAME);
    if (!cat) return; // new account: nothing to copy, the first write creates the docs
    console.log(`  copying ${CATALOGUE_NAME} into the cloud (once)…`);
    const docs = allDocs(cat);
    let done = 0;
    for (const part of chunks(docs)) {
      await halving(part, async (p) => {
        const b = writeBatch(db);
        for (const w of p) b.set(ref(`${w.col}/${w.id}`), { ...w.body, rev: newRev(), u: serverTimestamp() });
        await b.commit();
      });
      done += part.length;
      process.stdout.write(`\r  copied ${done} / ${docs.length} docs`);
    }
    process.stdout.write('\n');
    await setDoc(ref(META), { migratedAt: Date.now(), by: 'Importer', fromVersion: null });
  }

  async function loadAll() {
    const out = { albums: {}, artists: {} };
    for (const [col, key] of [
      [ALBUMS, 'albums'],
      [ARTISTS, 'artists'],
    ]) {
      const snap = await getDocs(collection(db, `${base}/${col}`));
      for (const d of snap.docs) {
        const data = d.data();
        out[key][d.id] = { body: strip(data), rev: data.rev ?? null, u: data.u?.toMillis?.() ?? 0 };
      }
    }
    return out;
  }

  /**
   * Someone else wrote these docs: take their version of every item this run hasn't changed
   * (same as when read), in `cat` and in the baseline.
   */
  function rebase(cat, current) {
    cat.removed ??= { tracks: {}, albums: {}, artists: {} };
    base0.removed ??= { tracks: {}, albums: {}, artists: {} };
    for (const { col, id, data } of current) {
      const key = col === ALBUMS ? 'albums' : 'artists';
      const held = frags[key][id]?.body ?? {};
      const theirs = data && !data.gone ? strip(data) : {};
      const docKey = theirs.key ?? held.key;
      // [field in the doc, catalogue map, id in that map]
      const items = [];
      const mapItems = (field, map) => {
        for (const k of new Set([...Object.keys(held[field] ?? {}), ...Object.keys(theirs[field] ?? {})])) items.push([field, map, k]);
      };
      if (col === ALBUMS) {
        items.push(['album', 'albums', docKey], ['rmAlbum', 'removed.albums', docKey]);
        mapItems('tracks', 'tracks');
        mapItems('rmTracks', 'removed.tracks');
      } else {
        items.push(['artist', 'artists', docKey], ['rmArtist', 'removed.artists', docKey]);
      }
      const at = (c, map) => (map.startsWith('removed.') ? c.removed[map.slice(8)] : c[map]);
      for (const [field, map, k] of items) {
        const isMap = field === 'tracks' || field === 'rmTracks';
        const mine = at(cat, map)[k];
        const was = at(base0, map)[k];
        if (stable(mine) !== stable(was)) continue; // changed by this run: ours wins
        const next = isMap ? theirs[field]?.[k] : theirs[field];
        if (next === undefined) {
          delete at(cat, map)[k];
          delete at(base0, map)[k];
        } else {
          at(cat, map)[k] = clone(next);
          at(base0, map)[k] = clone(next);
        }
      }
      if (data) frags[key][id] = { body: strip(data), rev: data.rev ?? null, u: data.u?.toMillis?.() ?? 0 };
      else delete frags[key][id];
    }
  }

  await migrate();
  frags = await loadAll();

  return {
    describe: () => 'Firestore (cloud library)',

    /** Close the connection so the process can exit. */
    async close() {
      await terminate(db).catch(() => {});
      await deleteApp(app).catch(() => {});
    },

    /** The catalogue as it is now (a copy this run can change). */
    async read() {
      // a copy: `join` shares objects with the docs held here, and the import changes `cat` in place
      base0 = structuredClone(join(frags));
      return structuredClone(base0);
    },

    /** Write what changed in `cat` since the last read / write. */
    async write(cat) {
      for (let attempt = 1; ; attempt++) {
        const next = structuredClone(cat);
        const writes = diff(frags, next);
        if (!writes.length) return 0;
        let conflict = null;
        const parts = chunks(writes);
        while (parts.length) {
          const part = parts.shift();
          const revs = part.map(() => newRev());
          let res;
          try {
            res = await runTransaction(db, async (tx) => {
              const snaps = await Promise.all(part.map((w) => tx.get(ref(`${w.col}/${w.id}`))));
              const current = [];
              snaps.forEach((s, i) => {
                const w = part[i];
                const data = s.exists() ? s.data() : null;
                const live = data && !data.gone;
                const ok = w.expect === null ? !live : (data?.rev ?? null) === w.expect;
                if (!ok) current.push({ col: w.col, id: w.id, data });
              });
              if (current.length) return current;
              part.forEach((w, i) => tx.set(ref(`${w.col}/${w.id}`), { ...w.body, rev: revs[i], u: serverTimestamp() }));
              return null;
            });
          } catch (e) {
            // Firestore found the commit too big: the two halves on their own
            if (part.length < 2 || !tooBig(e)) throw e;
            const mid = Math.ceil(part.length / 2);
            parts.unshift(part.slice(0, mid), part.slice(mid));
            continue;
          }
          if (res) {
            conflict = res;
            break;
          }
          part.forEach((w, i) => {
            const key = w.col === ALBUMS ? 'albums' : 'artists';
            frags[key][w.id] = { body: w.body, rev: revs[i], u: 0 };
          });
        }
        // what was written is the new baseline for "changed by this run"
        base0 = structuredClone(join(frags));
        if (!conflict) return writes.length;
        if (attempt >= 5) throw new Error('The library kept changing in the app while importing; run the import again.');
        console.warn(`  ↻ ${conflict.length} album/artist ${conflict.length === 1 ? 'doc was' : 'docs were'} changed in the app meanwhile, merging`);
        rebase(cat, conflict);
      }
    },
  };
}
