const DB_PREFIX = 'shrimp_v3_db_';
const DB_VERSION = 1;
const openPromises = new Map();
const photoUrlCache = new Map();

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function getScopeKey(serverUrl, userId) {
  return `${simpleHash(String(serverUrl || 'default'))}_${String(userId || 'anon')}`;
}

function getDb(scopeKey) {
  if (openPromises.has(scopeKey)) return openPromises.get(scopeKey);
  const p = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(`${DB_PREFIX}${scopeKey}`, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'mutationId' });
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  openPromises.set(scopeKey, p);
  return p;
}

async function runTx(scopeKey, storeName, mode, fn) {
  const db = await getDb(scopeKey);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}

export const EMPTY_DATASET = {
  ponds: [],
  cropCycles: [],
  feedLogs: [],
  costs: [],
  revenues: [],
  medicationLogs: [],
  samplings: [],
  historicalRecords: [],
  settings: {},
  lastSyncAt: ''
};

export async function loadLocalDataset(scopeKey) {
  try {
    const data = await runTx(scopeKey, 'meta', 'readonly', (s) => s.get('dataset'));
    return data ? { ...EMPTY_DATASET, ...data } : { ...EMPTY_DATASET };
  } catch {
    return { ...EMPTY_DATASET };
  }
}

export async function saveLocalDataset(scopeKey, dataset) {
  try {
    await runTx(scopeKey, 'meta', 'readwrite', (s) => s.put(dataset, 'dataset'));
  } catch {}
}

export async function enqueueOutbox(scopeKey, mutation) {
  await runTx(scopeKey, 'outbox', 'readwrite', (s) => s.put(mutation));
}

export async function listOutbox(scopeKey) {
  try {
    const items = await runTx(scopeKey, 'outbox', 'readonly', (s) => s.getAll());
    return Array.isArray(items) ? items.sort((a, b) => a.createdAt - b.createdAt) : [];
  } catch {
    return [];
  }
}

export async function removeOutboxItems(scopeKey, mutationIds) {
  if (!mutationIds?.length) return;
  const db = await getDb(scopeKey);
  await new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    mutationIds.forEach((id) => store.delete(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveLocalPhotoBlob(scopeKey, photoId, blob) {
  const objUrl = URL.createObjectURL(blob);
  photoUrlCache.set(photoId, objUrl);
  try {
    await runTx(scopeKey, 'photos', 'readwrite', (s) => s.put(blob, photoId));
  } catch {}
  return objUrl;
}

export async function getLocalPhotoBlob(scopeKey, photoId) {
  try {
    return await runTx(scopeKey, 'photos', 'readonly', (s) => s.get(photoId));
  } catch {
    return null;
  }
}

export async function getLocalPhotoUrl(scopeKey, photoId) {
  if (photoUrlCache.has(photoId)) return photoUrlCache.get(photoId);
  const blob = await getLocalPhotoBlob(scopeKey, photoId);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  photoUrlCache.set(photoId, url);
  return url;
}

export async function removeLocalPhotoBlob(scopeKey, photoId) {
  photoUrlCache.delete(photoId);
  try {
    await runTx(scopeKey, 'photos', 'readwrite', (s) => s.delete(photoId));
  } catch {}
}
