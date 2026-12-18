const databaseName = "foyer";
const version = 3;

/** The member's unsent changes, by when each was kept, with an index on the member and on the
 *  change. */
export const unsentChangesStore = "unsent-changes";
/** The member signed in on the browser and their household's spaces, in one record. */
export const signedInStore = "signed-in";
/** The files of the pictures the member stuck that the household doesn't have yet, by image id,
 *  with an index on the member. */
export const unsentPicturesStore = "unsent-pictures";

let opened: Promise<IDBDatabase | null> | undefined;

function database(): Promise<IDBDatabase | null> {
  opened ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(databaseName, version);
      request.onupgradeneeded = ({ oldVersion }) => {
        const db = request.result;
        if (oldVersion < 1) {
          const store = db.createObjectStore(unsentChangesStore, { autoIncrement: true });
          store.createIndex("memberId", "memberId");
          store.createIndex("changeId", "changeId");
        }
        if (oldVersion < 2) db.createObjectStore(signedInStore);
        if (oldVersion < 3) {
          const store = db.createObjectStore(unsentPicturesStore, { keyPath: "imageId" });
          store.createIndex("memberId", "memberId");
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opened = undefined;
        };
        resolve(db);
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opened;
}

/** Runs `work` on the browser's IndexedDB store `name` in one transaction, and resolves with what
 *  the function it returns gives once the transaction completes, or `fallback` when the browser
 *  keeps nothing or the transaction fails. */
export function inStore<T>(
  name: string,
  mode: IDBTransactionMode,
  fallback: T,
  work: (store: IDBObjectStore) => () => T,
): Promise<T> {
  return database().then(
    (db) =>
      new Promise<T>((resolve) => {
        if (!db) return resolve(fallback);
        try {
          const transaction = db.transaction(name, mode);
          const result = work(transaction.objectStore(name));
          transaction.oncomplete = () => resolve(result());
          transaction.onerror = () => resolve(fallback);
          transaction.onabort = () => resolve(fallback);
        } catch {
          resolve(fallback);
        }
      }),
  );
}
