// The bundles read in are kept in this browser's IndexedDB (database «dhlab-kollokasjoner», store «bundles»),
// so a working session survives a reload. Without IndexedDB the app still works, but forgets on reload.

const DB = 'dhlab-kollokasjoner';
const STORE = 'bundles';

function open() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no IndexedDB'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result);
    t.onerror = () => reject(t.error);
  });
}

export async function loadAll() {
  try {
    const all = (await tx('readonly', (s) => s.getAll())) || [];
    return all.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  } catch {
    return [];
  }
}

export const saveItem = (item) => tx('readwrite', (s) => s.put(item)).catch(() => {});
export const removeItem = (id) => tx('readwrite', (s) => s.delete(id)).catch(() => {});
