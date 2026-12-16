import * as SecureStore from "expo-secure-store";

const key = "pen-touched";

/** When a pen last touched a page on this iPad, in milliseconds since 1970, which it keeps in the
 *  Keychain, never synced; or null when it kept none it can read. */
export function readKeptPen(): number | null {
  try {
    return timeOf(SecureStore.getItem(key));
  } catch {
    return null;
  }
}

/** Keeps when a pen last touched a page on this iPad. */
export async function keepPen(touchedAt: number): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, String(touchedAt));
  } catch {}
}

function timeOf(kept: string | null): number | null {
  const time = Number(kept ?? Number.NaN);
  return Number.isFinite(time) ? time : null;
}
