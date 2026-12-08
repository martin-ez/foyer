import * as SecureStore from "expo-secure-store";

/** What remembers the space last picked for it on each device: what's added from the Calendar,
 *  and new events, wherever they're added. */
export type PickedIn = "calendar" | "event";

/** The space last picked for something added from a view, which the iPad keeps for itself, in the
 *  Keychain, the one place the app stores anything; or null when none was picked. */
export async function readLastSpace(view: PickedIn): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(`${view}-space`);
  } catch {
    return null;
  }
}

/** Keeps the space last picked for something added from a view on this device. */
export async function keepLastSpace(view: PickedIn, spaceId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(`${view}-space`, spaceId);
  } catch {}
}
