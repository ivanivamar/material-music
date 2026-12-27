/**
 * Minimal IndexedDB key-value store. Two object stores:
 *   kv     — the cached catalogue and other small state
 *   covers — cover image blobs keyed by Drive file id
 * Everything here is a cache: any failure (private mode, quota) falls back to "not cached".
 */
const DB_NAME = 'material-music'
const DB_VERSION = 1
export type StoreName = 'kv' | 'covers'
/** the database's name before the app's rename (Dec 2026): emptied into the new one once, then deleted */
const OLD_DB = 'pelagic'

let dbp: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      if (!db.objectStoreNames.contains('covers')) db.createObjectStore('covers')
    }
    req.onsuccess = () =>
      void moveOld(req.result)
        .catch(() => {})
        .then(() => resolve(req.result))
    req.onerror = () => reject(req.error)
  })
  dbp.catch(() => (dbp = null))
  return dbp
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error)
  })

/** Copy the old database (small state first, then the covers in batches) and delete it. */
async function moveOld(db: IDBDatabase): Promise<void> {
  const old = await new Promise<IDBDatabase | null>((resolve) => {
    const req = indexedDB.open(OLD_DB)
    // it doesn't exist: don't create it
    req.onupgradeneeded = () => req.transaction?.abort()
    req.onsuccess = () => resolve(req.result)
    req.onerror = (e) => (e.preventDefault(), resolve(null))
  })
  if (!old) return
  const copy = async (store: StoreName) => {
    if (!old.objectStoreNames.contains(store)) return
    const list = old.transaction(store).objectStore(store).getAllKeys()
    await done(list.transaction!)
    for (let i = 0; i < list.result.length; i += 50) {
      const keys = list.result.slice(i, i + 50)
      const from = old.transaction(store)
      const got = keys.map((k) => from.objectStore(store).get(k))
      await done(from)
      const to = db.transaction(store, 'readwrite')
      const s = to.objectStore(store)
      keys.forEach((k, j) => {
        const has = s.getKey(k)
        // what the new one already has is newer
        has.onsuccess = () => has.result === undefined && s.put(got[j].result, k)
      })
      await done(to)
    }
  }
  await copy('kv')
  if (old.objectStoreNames.contains('kv')) {
    const tx = old.transaction('kv', 'readwrite')
    tx.objectStore('kv').clear()
    await done(tx)
  }
  // the covers can take a while; the app doesn't wait for them
  void copy('covers')
    .catch(() => {})
    .then(() => {
      old.close()
      indexedDB.deleteDatabase(OLD_DB)
    })
}

function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode)
        const req = fn(tx.objectStore(store))
        tx.oncomplete = () => resolve(req.result as T)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      }),
  )
}

export async function idbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  try {
    return await run<T | undefined>(store, 'readonly', (s) => s.get(key))
  } catch {
    return undefined
  }
}

export async function idbSet(store: StoreName, key: string, value: unknown): Promise<void> {
  try {
    await run(store, 'readwrite', (s) => s.put(value, key))
  } catch {
    /* cache only */
  }
}

export async function idbClear(store: StoreName): Promise<void> {
  try {
    await run(store, 'readwrite', (s) => s.clear())
  } catch {
    /* cache only */
  }
}
