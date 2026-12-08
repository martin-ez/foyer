import * as SecureStore from "expo-secure-store";

function keyOf(memberId: string): string {
  return `folded-items-${memberId}`;
}

/** The ids of the items whose items under them the member folded away in lists on the iPad, which
 *  keeps them in the Keychain; none when it kept nothing it can read. */
export function readFoldedItems(memberId: string): string[] {
  try {
    const kept: unknown = JSON.parse(SecureStore.getItem(keyOf(memberId)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Keeps the ids of the items the member has folded on the iPad, in place of those kept before. */
export async function keepFoldedItems(memberId: string, itemIds: readonly string[]): Promise<void> {
  try {
    await SecureStore.setItemAsync(keyOf(memberId), JSON.stringify(itemIds));
  } catch {}
}
