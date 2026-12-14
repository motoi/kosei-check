// 依頼一覧はこのブラウザの IndexedDB にだけ保存する（サーバーには送らない）
const DB = 'kosei-check';
const STORE = 'requests';

function open() {
  return new Promise((ok, ng) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((ok, ng) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => ok(out && 'result' in out ? out.result : out);
    t.onerror = () => ng(t.error);
  });
}

export const store = {
  all: () => tx('readonly', (s) => s.getAll()),
  get: (id) => tx('readonly', (s) => s.get(id)),
  put: (rec) => tx('readwrite', (s) => { s.put(rec); }),
  remove: (id) => tx('readwrite', (s) => { s.delete(id); }),
};
