// Saving pools: IndexedDB (a large quota, unlike localStorage's ~5 MB), gzip
// compressed when the browser supports CompressionStream. Works on the page
// and inside the simulation worker.
const DB = 'tidepool';
const STORE = 'saves';
const KEY = 'current';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

async function gzip(text) {
  if (typeof CompressionStream === 'undefined') return text;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}

async function gunzip(data) {
  if (typeof data === 'string') return data;
  const stream = data.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export const storageAvailable = () => typeof indexedDB !== 'undefined';

// Save any JSON-able record. Returns { bytes, raw } (stored size, JSON size).
export async function saveRecord(record) {
  const text = JSON.stringify(record);
  const data = await gzip(text);
  const db = await openDb();
  try {
    await tx(db, 'readwrite', (s) => s.put(data, KEY));
  } finally {
    db.close();
  }
  return { bytes: typeof data === 'string' ? data.length : data.size, raw: text.length };
}

export async function loadRecord() {
  const db = await openDb();
  let data;
  try {
    data = await tx(db, 'readonly', (s) => s.get(KEY));
  } finally {
    db.close();
  }
  if (!data) return null;
  return JSON.parse(await gunzip(data));
}

export async function clearRecord() {
  const db = await openDb();
  try {
    await tx(db, 'readwrite', (s) => s.delete(KEY));
  } finally {
    db.close();
  }
}
