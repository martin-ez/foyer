import { newId } from "@foyer/shared/documents";
import {
  type CopyState,
  emptyCopy,
  type KeptChange,
  type KeptPicture,
  type KeptRow,
  reaches,
  type Storage,
  type Unsent,
} from "./storage";

const version = 1;

const stores = { copy: "copy", rows: "rows", changes: "changes", pictures: "pictures" } as const;

type StoreName = keyof typeof stores;

type StoredChange = KeptChange & { tab: string };

const copyKey = "state";

const goneKeptFor = 10_000;

/** What the web app keeps for a member, in an IndexedDB database of their own, which the browser's
 *  tabs share. Each tab sends the changes made in it, and those of tabs that have closed. In a
 *  browser that keeps nothing, as some private windows do, nothing is kept. */
export function browserStorage(memberId: string): Storage {
  const tab = newId();
  let lock: ReturnType<typeof holdLock> | null = null;
  let database: Promise<IDBDatabase | null> | null = null;
  const name = `foyer-documents-${memberId}`;

  const run = async <T>(
    names: StoreName[],
    mode: IDBTransactionMode,
    fallback: T,
    work: (store: (name: StoreName) => IDBObjectStore) => () => T,
  ): Promise<T> => {
    database ??= openDatabase(name, () => {
      database = Promise.resolve(null);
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
    lock ??= holdLock(tab);
    await lock.held;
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

  const forgetCopy = () =>
    run(["copy", "rows"], "readwrite", undefined, (store) => {
      store("rows").clear();
      store("copy").clear();
      return () => undefined;
    });

  const forgetLongGone = ({ copy, rows }: { copy: CopyState | null; rows: KeptRow[] }) => {
    const before = (copy?.cursor ?? 0) - goneKeptFor;
    const longGone = rows.filter(({ row, seq }) => row === null && seq < before);
    if (longGone.length === 0) return;
    run(["rows"], "readwrite", undefined, (store) => {
      for (const { key } of longGone) {
        whenKept(store("rows"), key, (kept) => {
          if (kept?.row === null) store("rows").delete(key);
        });
      }
      return () => undefined;
    });
  };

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
      forgetLongGone(kept);
      return { ...kept, ...(await adopt()) };
    },
    adopt,
    async keepCopy(copy, from, rows) {
      const kept = await run(["copy", "rows"], "readwrite", false, (store) => {
        const before = store("copy").get(copyKey);
        before.onsuccess = () => {
          const last = before.result as CopyState | undefined;
          if (last?.generation !== copy.generation) return;
          if (reaches(last, from, copy)) store("copy").put(copy, copyKey);
          for (const row of rows) {
            whenKept(store("rows"), row.key, (older) => {
              if ((older?.seq ?? -1) <= row.seq) store("rows").put(row);
            });
          }
        };
        return () => true;
      });
      if (!kept) await forgetCopy();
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
    forgetCopy,
    async forgetAll() {
      const opened = await database;
      opened?.close();
      database = Promise.resolve(null);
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
      database = Promise.resolve(null);
      lock?.release();
    },
  };
}

function whenKept(
  rows: IDBObjectStore,
  key: string,
  then: (row: KeptRow | undefined) => void,
): void {
  const request = rows.get(key);
  request.onsuccess = () => then(request.result as KeptRow | undefined);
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

function holdLock(tab: string): { held: Promise<void>; release(): void } {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    if (!navigator.locks) return resolve();
    navigator.locks
      .request(lockOf(tab), () => {
        resolve();
        return new Promise<void>((letGo) => {
          release = letGo;
        });
      })
      .catch(() => resolve());
  });
  return { held, release: () => release() };
}

async function openTabs(): Promise<Set<string>> {
  const locks = await navigator.locks?.query().catch(() => null);
  const names = (locks?.held ?? []).map(({ name = "" }) => name);
  const prefix = lockOf("");
  return new Set(
    names.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length)),
  );
}
