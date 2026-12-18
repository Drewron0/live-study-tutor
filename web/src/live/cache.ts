/** Tiny IndexedDB key-value store (animations are cached per concept, SPEC §7). */

const DB = "live-tutor";
const STORE = "animations";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      }),
  );
}

/** Missing key or no IndexedDB (private mode): undefined, never throws. */
export async function cacheGet(key: string): Promise<string | undefined> {
  try {
    return await run<string | undefined>("readonly", (s) => s.get(key));
  } catch {
    return undefined;
  }
}

export async function cachePut(key: string, value: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.put(value, key));
  } catch {
    /* caching is best effort */
  }
}
