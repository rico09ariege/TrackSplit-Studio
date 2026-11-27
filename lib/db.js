// Tiny IndexedDB wrapper for recordings (Blobs are structured-cloneable).

const DB_NAME = 'sample-clone';
const STORE = 'recordings';
const VERSION = 1;

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function tx(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const store = transaction.objectStore(STORE);
    let result;
    try {
      result = work(store);
    } catch (error) {
      transaction.abort();
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(result?.result ?? result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'));
  });
}

export async function saveRecording(recording) {
  await tx('readwrite', (store) => store.put(recording));
  return recording;
}

export async function getRecording(id) {
  return tx('readonly', (store) => store.get(id));
}

export async function listRecordings() {
  return tx('readonly', (store) => store.getAll());
}

export async function patchRecording(id, patch) {
  const current = await getRecording(id);
  if (!current) throw new Error('Enregistrement introuvable');
  const next = { ...current, ...patch, updatedAt: Date.now() };
  await saveRecording(next);
  return next;
}

export async function deleteRecording(id) {
  await tx('readwrite', (store) => store.delete(id));
}

export function newId() {
  return crypto.randomUUID();
}
