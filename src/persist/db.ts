/**
 * Tiny IndexedDB key-value wrapper. Only used in 本地档案模式 (opt-in).
 * Stored keys:
 *   archive  – { dataset (headphone records only), profiles, savedAt }
 *   lyrics   – lyric lines the user pasted for the flowing stage background
 * Nothing else from the Health export is ever stored.
 */
const DB_NAME = 'soundarchive';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IDB_UNAVAILABLE'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB_OPEN_FAILED'));
    req.onblocked = () => reject(new Error('IDB_BLOCKED'));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error ?? new Error('IDB_TX_FAILED'));
      t.onabort = () => reject(t.error ?? new Error('IDB_TX_ABORTED'));
    });
  } finally {
    db.close();
  }
}

export const idbGet = <T>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
export const idbSet = (key: string, value: unknown) => tx('readwrite', (s) => s.put(value, key));
export const idbDel = (key: string) => tx('readwrite', (s) => s.delete(key));

export function idbDeleteDatabase(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve();
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

export async function storageEstimate(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  try {
    if (!navigator.storage?.estimate) return null;
    const e = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted };
  } catch {
    return null;
  }
}

export async function requestPersistence(): Promise<boolean> {
  try {
    return navigator.storage?.persist ? await navigator.storage.persist() : false;
  } catch {
    return false;
  }
}

/** localStorage keys used by the app (all removed by "清除全部本地数据"). */
export const LS_KEYS = {
  prefs: 'sa.prefs',
  mode: 'sa.mode',
  onboarding: 'sa.seenWelcome',
};

export function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function lsSet(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode / quota: preferences just won't persist */
  }
}
export function lsClear() {
  try {
    for (const k of Object.values(LS_KEYS)) localStorage.removeItem(k);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith('sa.')) localStorage.removeItem(k);
    }
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
}
