import { inStore, unsentChangesStore } from "./browser-database";
import type { KeptChange, UnsentChanges } from "./household-sync";

type StoredChange = KeptChange & { memberId: string };

function inUnsentChanges<T>(
  mode: IDBTransactionMode,
  fallback: T,
  work: (store: IDBObjectStore) => () => T,
): Promise<T> {
  return inStore(unsentChangesStore, mode, fallback, work);
}

function deleteEach(store: IDBObjectStore, request: IDBRequest<IDBValidKey[]>): void {
  request.onsuccess = () => {
    for (const key of request.result) store.delete(key);
  };
}

/** The member's unsent changes, kept in the browser's IndexedDB between launches of the web app,
 *  committed at once, so that closing the tab right after a change still keeps it. If the browser
 *  keeps nothing, as some private windows do, nothing is kept. */
export function unsentChangesOf(memberId: string): UnsentChanges | undefined {
  return {
    load: () =>
      inUnsentChanges<KeptChange[]>("readonly", [], (store) => {
        const request = store.index("memberId").getAll(memberId);
        return () =>
          (request.result as StoredChange[]).map(({ changeId, encoded, describe }) => ({
            changeId,
            encoded,
            describe,
          }));
      }),
    keep: (changes) => {
      inUnsentChanges("readwrite", undefined, (store) => {
        for (const change of changes) store.add({ ...change, memberId } satisfies StoredChange);
        store.transaction.commit();
        return () => undefined;
      });
    },
    forget: (changeIds) => {
      inUnsentChanges("readwrite", undefined, (store) => {
        const byChange = store.index("changeId");
        for (const changeId of changeIds) deleteEach(store, byChange.getAllKeys(changeId));
        return () => undefined;
      });
    },
  };
}

/** Forgets every unsent change kept for the member, as when they sign out. */
export function forgetUnsentChanges(memberId: string): Promise<void> {
  return inUnsentChanges("readwrite", undefined, (store) => {
    deleteEach(store, store.index("memberId").getAllKeys(memberId));
    return () => undefined;
  });
}
