import { keptSpacesOf } from "./browser-signed-in";
import { forgetUnsentChanges, unsentChangesOf } from "./browser-unsent-changes";
import { forgetUnsentPictures, unsentPicturesOf } from "./browser-unsent-pictures";
import type { DeviceStorage } from "./device-storage";

/** In the browser's IndexedDB, the member's unsent changes and pictures and the household's
 *  spaces: the rest of what the household sends is kept in memory, and the browser keeps the
 *  pictures it fetched. */
export function deviceStorageOf(memberId: string): DeviceStorage {
  return {
    unsent: unsentChangesOf(memberId),
    unsentPictures: unsentPicturesOf(memberId),
    keptSpaces: keptSpacesOf(memberId),
  };
}

/** Forgets the member's unsent changes and pictures, as when they sign out. */
export async function forgetDeviceStorage(memberId: string): Promise<void> {
  await Promise.all([forgetUnsentChanges(memberId), forgetUnsentPictures(memberId)]);
}

/** Forgets the member's unsent changes and pictures once the household ends their session: only
 *  the iPad keeps them for when the member signs in again. */
export async function forgetEndedSession(memberId: string): Promise<void> {
  await Promise.all([forgetUnsentChanges(memberId), forgetUnsentPictures(memberId)]);
}

/** Does nothing: the browser keeps each member's unsent changes apart, and never sends them as
 *  another member's. */
export async function forgetOtherMembers(_memberId: string): Promise<void> {}
