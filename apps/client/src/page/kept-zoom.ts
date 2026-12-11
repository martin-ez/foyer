import * as SecureStore from "expo-secure-store";
import type { PageKind } from "./page-bar";
import type { ZoomStep } from "./zoom-steps";

/** The step a kind of page was last left at on the iPad, which keeps it in the Keychain, the one
 *  place the app stores anything; or null when it kept none it can read. */
export function readKeptZoom(kind: PageKind): string | null {
  try {
    return SecureStore.getItem(`zoom-${kind}`);
  } catch {
    return null;
  }
}

/** Keeps the step a kind of page was left at on the iPad, for it to open at next time. */
export async function keepZoom(kind: PageKind, step: ZoomStep): Promise<void> {
  try {
    await SecureStore.setItemAsync(`zoom-${kind}`, step);
  } catch {}
}
