import type { FoldedWhat } from "./folded-items";

function keyOf(what: FoldedWhat, memberId: string): string {
  return `folded-${what}-${memberId}`;
}

/** What the member folded in lists in this browser, as it was kept; undefined when it kept nothing
 *  it can read, or keeps nothing. */
export function readFolded(what: FoldedWhat, memberId: string): unknown {
  try {
    const kept = localStorage.getItem(keyOf(what, memberId));
    return kept === null ? undefined : JSON.parse(kept);
  } catch {
    return undefined;
  }
}

/** Keeps what the member has folded in this browser, in place of what was kept before. */
export async function keepFolded(what: FoldedWhat, memberId: string, kept: unknown): Promise<void> {
  try {
    localStorage.setItem(keyOf(what, memberId), JSON.stringify(kept));
  } catch {}
}
