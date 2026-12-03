// Persistent key/value store (IndexedDB) holding the last answer of every GET the app made,
// so the desktop app can show its data without a connection. Every call degrades to a no-op
// when IndexedDB is unavailable.
const DB_NAME = 'contacts-offline';
const STORE = 'responses';

let dbPromise = null;

function open() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise ??= new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  return dbPromise;
}

async function run(mode, fn) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export function saveResponse(path, raw) {
  return run('readwrite', (s) => s.put({ raw, savedAt: Date.now() }, path));
}

export async function loadResponse(path) {
  return (await run('readonly', (s) => s.get(path)))?.raw;
}

export function clearResponses() {
  return run('readwrite', (s) => s.clear());
}
