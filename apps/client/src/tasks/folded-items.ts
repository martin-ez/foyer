import * as SecureStore from "expo-secure-store";

/** What a member folds in lists: the items whose items under them they folded away, headings, or
 *  the sections at the end of a space's list they opened. */
export type FoldedWhat = "items" | "headings" | "sections";

function keyOf(what: FoldedWhat, memberId: string): string {
  return `folded-${what}-${memberId}`;
}

/** What the member folded in lists on the iPad, which keeps it in the Keychain, as it was kept;
 *  undefined when it kept nothing it can read. */
export function readFolded(what: FoldedWhat, memberId: string): unknown {
  try {
    const kept = SecureStore.getItem(keyOf(what, memberId));
    return kept === null ? undefined : JSON.parse(kept);
  } catch {
    return undefined;
  }
}

/** Keeps what the member has folded on the iPad, in place of what was kept before. */
export async function keepFolded(what: FoldedWhat, memberId: string, kept: unknown): Promise<void> {
  try {
    await SecureStore.setItemAsync(keyOf(what, memberId), JSON.stringify(kept));
  } catch {}
}
