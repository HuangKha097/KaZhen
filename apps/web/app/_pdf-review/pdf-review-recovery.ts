type SavedPdfReview<T> = { version: string; expiresAt: number; draft: T };
const retentionMs = 7 * 24 * 60 * 60_000;

async function withDraftStore<T>(work: (store: IDBObjectStore, finish: (value: T) => void) => void): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("kazhen-pdf-review", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts").createIndex("expiresAt", "expiresAt");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction("drafts", "readwrite");
      let result: T;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error);
      work(transaction.objectStore("drafts"), value => { result = value; });
    });
  } finally {
    db.close();
  }
}

export function loadPdfDraft<T>(key: string) {
  return withDraftStore<SavedPdfReview<T> | undefined>((store, finish) => {
    const expired = store.index("expiresAt").openKeyCursor(IDBKeyRange.upperBound(Date.now()));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (cursor) { store.delete(cursor.primaryKey); cursor.continue(); }
    };
    const request = store.get(key);
    request.onsuccess = () => {
      const previous = request.result as SavedPdfReview<T> | undefined;
      finish(previous && previous.expiresAt > Date.now() ? previous : undefined);
    };
  });
}

export function replacePdfDraft<T>(key: string, previousVersion: string | null, next?: { version: string; draft: T }) {
  return withDraftStore<boolean>((store, finish) => {
    const request = store.get(key);
    request.onsuccess = () => {
      const previous = request.result as SavedPdfReview<T> | undefined;
      if ((previous?.version ?? null) !== previousVersion) { finish(false); return; }
      if (next) store.put({ ...next, expiresAt: Date.now() + retentionMs }, key);
      else store.delete(key);
      finish(true);
    };
  });
}
