/**
 * Keeps a store whose doc is spread over several Firestore docs (lib/shards.ts) in step with the other
 * devices: a live listener that asks only for the docs changed since last time, and a push that writes only
 * the docs that differ from the cloud's.
 *
 * Nothing is overwritten blindly. A push checks each doc still has the `rev` seen here; if another device
 * wrote it first, that version is merged in (the store's own entry-by-entry merge) and the push goes again.
 *
 * The listener never causes a push, only a local change does. Two devices that disagree about what has
 * expired would otherwise keep answering each other.
 */
import { chunks, halving, newRev } from '../lib/catalogueDocs'
import { fingerprint, type Shard, type Shards } from '../lib/shards'
import { cloudFailed, onCloud, stable, withTimeout } from './cloud'
import type { SyncBackend } from './firebase'

/** What the cloud holds, as last seen here (kept with the store's local copy). */
export interface ShardCache {
  held: Record<string, { rev: string | null; sig: string }>
  /** server time (ms) of the newest change seen */
  lastU: number
}

interface Options {
  /** collection under users/<uid>/ */
  col: string
  /** the store's doc now, as shards, in the order to write them */
  split(): Shards
  /** merge the cloud's version of some shards into the store */
  merge(shards: Shards): void
  /** something in `cache()` changed: save it */
  changed(): void
}

/** ask again for docs a little older than the newest seen, in case writes landed out of order */
const OVERLAP_MS = 2 * 60_000
const COMMIT_MS = 60_000
const sigOf = (s: Shard) => fingerprint(stable(s))

export function shardSync(o: Options) {
  let held: ShardCache['held'] = {}
  let lastU = 0
  let live = false
  let generation = 0
  let waiters: (() => void)[] = []

  /** Take in the cloud's versions (null: the doc isn't there). */
  function take(docs: { id: string; data: Shard | null; u: number }[]) {
    const news: Shards = {}
    for (const { id, data, u } of docs) {
      if (u > lastU) lastU = u
      if (!data) {
        delete held[id]
        continue
      }
      const { rev, u: _u, ...body } = data
      // our own write coming back, or one already seen
      if (held[id] && held[id].rev === rev) continue
      held[id] = { rev: (rev as string | undefined) ?? null, sig: sigOf(body) }
      news[id] = body
    }
    if (Object.keys(news).length) o.merge(news)
  }

  return {
    restore(c: Partial<ShardCache> | undefined) {
      held = { ...c?.held }
      lastU = c?.lastU ?? 0
    },
    cache: (): ShardCache => ({ held, lastU }),

    /** Listen whenever the cloud is connected. Call once the local copy is read. */
    listen() {
      return onCloud((b) => {
        const gen = generation
        const off = b.watchChanged<Shard>(
          o.col,
          lastU ? Math.max(1, lastU - OVERLAP_MS) : 0,
          (docs, initial) => {
            if (gen !== generation) return
            take(docs.filter((d) => !d.pending))
            if (initial) {
              live = true
              waiters.forEach((w) => w())
              waiters = []
            }
            if (docs.length) o.changed()
          },
          (e) => cloudFailed(e),
        )
        return () => {
          live = false
          off()
        }
      })
    },

    /** Resolves once everything the cloud had is merged in. */
    ready(): Promise<void> {
      return live ? Promise.resolve() : withTimeout(new Promise<void>((r) => waiters.push(r)))
    },

    /** Write what differs from the cloud. Throws when that didn't work (nothing is lost: try again later). */
    async push(b: SyncBackend): Promise<void> {
      const gen = generation
      for (let attempt = 1; ; attempt++) {
        const all = o.split()
        const writes = Object.entries(all)
          .map(([id, body]) => ({ id, body, sig: sigOf(body) }))
          .filter((w) => held[w.id]?.sig !== w.sig)
        // a doc whose entries all expired
        for (const id of Object.keys(held)) if (!all[id] && held[id].sig !== sigOf({})) writes.push({ id, body: {}, sig: sigOf({}) })
        if (!writes.length) return
        let beaten = false
        for (const part of chunks(writes))
          await halving(part, async (p) => {
            const revs = p.map(newRev)
            const r = await withTimeout(b.commitIf(p.map((w, i) => ({ path: `${o.col}/${w.id}`, data: { ...w.body, rev: revs[i] }, expect: held[w.id]?.rev ?? null }))), COMMIT_MS)
            if (gen !== generation) throw new Error('Signed out.')
            if (r.ok) p.forEach((w, i) => (held[w.id] = { rev: revs[i], sig: w.sig }))
            else {
              beaten = true
              take(r.current.map((c) => ({ id: c.path.slice(o.col.length + 1), data: c.data, u: 0 })))
            }
          })
        o.changed()
        if (!beaten) return
        if (attempt === 5) throw new Error('Other devices keep changing this.')
      }
    },

    reset() {
      generation++
      held = {}
      lastU = 0
      live = false
      waiters = []
    },
  }
}
