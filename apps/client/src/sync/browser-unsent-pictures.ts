import { inStore, unsentPicturesStore } from "./browser-database";
import type { HeldPicture, UnsentPictures } from "./household-sync";

type StoredPicture = HeldPicture & { memberId: string };

function inUnsentPictures<T>(
  mode: IDBTransactionMode,
  fallback: T,
  work: (store: IDBObjectStore) => () => T,
): Promise<T> {
  return inStore(unsentPicturesStore, mode, fallback, work);
}

/** The files of the member's unsent pictures, kept in the browser's IndexedDB beside their unsent
 *  changes, committed at once. If the browser keeps nothing, nothing is kept. */
export function unsentPicturesOf(memberId: string): UnsentPictures {
  return {
    load: () =>
      inUnsentPictures<HeldPicture[]>("readonly", [], (store) => {
        const request = store.index("memberId").getAll(memberId);
        return () =>
          (request.result as StoredPicture[]).map(
            ({ imageId, pageId, width, height, picture, thumbnail }) => ({
              imageId,
              pageId,
              width,
              height,
              picture,
              thumbnail,
            }),
          );
      }),
    keep: (picture) => {
      inUnsentPictures("readwrite", undefined, (store) => {
        store.put({ ...picture, memberId } satisfies StoredPicture);
        store.transaction.commit();
        return () => undefined;
      });
    },
    forget: (imageIds) => {
      inUnsentPictures("readwrite", undefined, (store) => {
        for (const imageId of imageIds) store.delete(imageId);
        return () => undefined;
      });
    },
  };
}

/** Forgets every unsent picture kept for the member, as when they sign out. */
export function forgetUnsentPictures(memberId: string): Promise<void> {
  return inUnsentPictures("readwrite", undefined, (store) => {
    const request = store.index("memberId").getAllKeys(memberId);
    request.onsuccess = () => {
      for (const key of request.result) store.delete(key);
    };
    return () => undefined;
  });
}
