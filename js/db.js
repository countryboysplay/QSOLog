// Small promise wrapper over IndexedDB.
const VERSION = 1;

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export function openDB(name = 'hamlog') {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, VERSION);
    open.onupgradeneeded = () => {
      const d = open.result;
      if (!d.objectStoreNames.contains('qsos')) {
        const s = d.createObjectStore('qsos', { keyPath: 'id' });
        s.createIndex('call', 'call');
        s.createIndex('datetimeUtc', 'datetimeUtc');
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('lookupCache')) d.createObjectStore('lookupCache', { keyPath: 'call' });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(wrap(open.result));
  });
}

function wrap(idb) {
  const store = (name, mode = 'readonly') => idb.transaction(name, mode).objectStore(name);
  // Every contact write goes through put/putMany; onWrite lets sync follow them.
  const wrote = (s) => { if (s === 'qsos') api.onWrite?.(); };
  const api = {
    raw: idb,
    onWrite: null,
    get: (s, key) => req(store(s).get(key)),
    getAll: (s) => req(store(s).getAll()),
    getByIndex: (s, index, value) => req(store(s).index(index).getAll(value)),
    put: async (s, val) => { const tx = idb.transaction(s, 'readwrite'); tx.objectStore(s).put(val); await done(tx); wrote(s); return val; },
    putMany: async (s, vals) => { const tx = idb.transaction(s, 'readwrite'); const st = tx.objectStore(s); for (const v of vals) st.put(v); await done(tx); wrote(s); },
    del: async (s, key) => { const tx = idb.transaction(s, 'readwrite'); tx.objectStore(s).delete(key); await done(tx); },
    clear: async (s) => { const tx = idb.transaction(s, 'readwrite'); tx.objectStore(s).clear(); await done(tx); },
  };
  return api;
}
