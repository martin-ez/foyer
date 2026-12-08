function keyOf(memberId: string): string {
  return `folded-items-${memberId}`;
}

/** The ids of the items whose items under them the member folded away in lists in this browser;
 *  none when it kept nothing it can read, or keeps nothing. */
export function readFoldedItems(memberId: string): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(keyOf(memberId)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Keeps the ids of the items the member has folded in this browser, in place of those kept
 *  before. */
export async function keepFoldedItems(memberId: string, itemIds: readonly string[]): Promise<void> {
  try {
    localStorage.setItem(keyOf(memberId), JSON.stringify(itemIds));
  } catch {}
}
