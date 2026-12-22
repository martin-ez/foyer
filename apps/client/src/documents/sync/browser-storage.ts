import { newId } from "@foyer/shared/documents";
import {
  type CopyState,
  emptyCopy,
  type KeptChange,
  type KeptPicture,
  type KeptRow,
  type Storage,
  type Unsent,
} from "./storage";

const version = 1;

const stores = { copy: "copy", rows: "rows", changes: "changes", pictures: "pictures" } as const;

type StoreName = keyof typeof stores;

type StoredChange = KeptChange & { tab: string };

const copyKey = "state";

/** What the web app keeps for a member, in an IndexedDB database of their own, which the browser's
 *  tabs share. Each tab sends the changes made in it, and those of tabs that have closed. In a
 *  browser that keeps nothing, as some private windows do, nothing is kept. */
export function browserStorage(memberId: string): Storage {
  const tab = newId();
  const release = holdLock(tab);
  let database: Promise<IDBDatabase | null> | null = null;
  const name = `foyer-documents-${memberId}`;

  const run = async <T>(
    names: StoreName[],
    mode: IDBTransactionMode,
    fallback: T,
    work: (store: (name: StoreName) => IDBObjectStore) => () => T,
  ): Promise<T> => {
    database ??= openDatabase(name, () => {
      database = null;
    });
    const opened = await database;
    if (!opened) return fallback;
    return new Promise<T>((resolve) => {
      try {
        const transaction = opened.transaction(names, mode);
        const result = work((store) => transaction.objectStore(store));
        transaction.oncomplete = () => resolve(result());
        transaction.onerror = () => resolve(fallback);
        transaction.onabort = () => resolve(fallback);
      } catch {
        resolve(fallback);
      }
    });
  };

  const adopt = async (): Promise<Unsent> => {
    await release.held;
    const open = await openTabs();
    return run(["changes", "pictures"], "readwrite", { changes: [], pictures: [] }, (store) => {
      const changes: KeptChange[] = [];
      const kept = store("changes").getAll();
      kept.onsuccess = () => {
        for (const change of kept.result as StoredChange[]) {
          if (change.tab === tab || open.has(change.tab)) continue;
          store("changes").put({ ...change, tab } satisfies StoredChange);
          changes.push(change);
        }
      };
      const pictures = store("pictures").getAll();
      return () => ({
        changes: changes.sort((a, b) => a.order - b.order),
        pictures: (pictures.result as KeptPicture[]).map(({ pictureId, uploaded }) => ({
          pictureId,
          uploaded,
        })),
      });
    });
  };

  const startCopy = (generation: string) =>
    run(["copy", "rows"], "readwrite", undefined, (store) => {
      store("rows").clear();
      store("copy").put(emptyCopy(generation), copyKey);
      return () => undefined;
    });

  return {
    async load() {
      const nothing = { copy: null, rows: [] };
      const kept = await run<{ copy: CopyState | null; rows: KeptRow[] }>(
        ["copy", "rows"],
        "readonly",
        nothing,
        (store) => {
          const copy = store("copy").get(copyKey);
          const rows = store("rows").getAll();
          return () => ({ copy: copy.result ?? null, rows: rows.result });
        },
      );
      return { ...kept, ...(await adopt()) };
    },
    adopt,
    keepCopy(copy, rows) {
      run(["copy", "rows"], "readwrite", undefined, (store) => {
        const before = store("copy").get(copyKey);
        before.onsuccess = () => {
          const kept = before.result as CopyState | undefined;
          if (kept?.generation !== copy.generation) return;
          if (copy.cursor >= kept.cursor) store("copy").put(copy, copyKey);
          for (const row of rows) {
            const older = store("rows").get(row.key);
            older.onsuccess = () => {
              if (((older.result as KeptRow | undefined)?.seq ?? -1) <= row.seq) {
                store("rows").put(row);
              }
            };
          }
        };
        return () => undefined;
      });
    },
    startCopy,
    keepChanges(changes) {
      run(["changes"], "readwrite", undefined, (store) => {
        for (const change of changes) {
          store("changes").put({ ...change, tab } satisfies StoredChange);
        }
        store("changes").transaction.commit();
        return () => undefined;
      });
    },
    forgetChanges(changeIds) {
      run(["changes"], "readwrite", undefined, (store) => {
        for (const changeId of changeIds) store("changes").delete(changeId);
        return () => undefined;
      });
    },
    keepPicture(picture) {
      run(["pictures"], "readwrite", undefined, (store) => {
        store("pictures").put(picture);
        return () => undefined;
      });
    },
    readPicture: (pictureId) =>
      run<KeptPicture | null>(["pictures"], "readonly", null, (store) => {
        const picture = store("pictures").get(pictureId);
        return () => picture.result ?? null;
      }),
    forgetPicture(pictureId) {
      run(["pictures"], "readwrite", undefined, (store) => {
        store("pictures").delete(pictureId);
        return () => undefined;
      });
    },
    forgetCopy: () =>
      run(["copy", "rows"], "readwrite", undefined, (store) => {
        store("rows").clear();
        store("copy").clear();
        return () => undefined;
      }),
    async forgetAll() {
      const opened = await database;
      opened?.close();
      database = null;
      await new Promise<void>((resolve) => {
        try {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = () => resolve();
          request.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    },
    async close() {
      const written: StoreName[] = ["copy", "rows", "changes", "pictures"];
      await run(written, "readwrite", undefined, () => () => undefined);
      const opened = await database;
      opened?.close();
      database = null;
      release.now();
    },
  };
}

function openDatabase(name: string, closed: () => void): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => {
        const database = request.result;
        database.createObjectStore(stores.copy);
        database.createObjectStore(stores.rows, { keyPath: "key" });
        database.createObjectStore(stores.changes, { keyPath: "changeId" });
        database.createObjectStore(stores.pictures, { keyPath: "pictureId" });
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          closed();
        };
        resolve(database);
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const lockOf = (tab: string) => `foyer-documents-tab-${tab}`;

function holdLock(tab: string): { held: Promise<void>; now(): void } {
  let now = () => {};
  const held = new Promise<void>((resolve) => {
    if (!navigator.locks) return resolve();
    navigator.locks
      .request(lockOf(tab), () => {
        resolve();
        return new Promise<void>((letGo) => {
          now = letGo;
        });
      })
      .catch(() => resolve());
  });
  return { held, now: () => now() };
}

async function openTabs(): Promise<Set<string>> {
  const locks = await navigator.locks?.query().catch(() => null);
  const names = (locks?.held ?? []).map(({ name = "" }) => name);
  const prefix = lockOf("");
  return new Set(
    names.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length)),
  );
}
