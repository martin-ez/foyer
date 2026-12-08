import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { keepFoldedItems, readFoldedItems } from "./folded-items";

let held: { memberId: string; folded: ReadonlySet<string> } | null = null;
const listeners = new Set<() => void>();

/** The ids of the items the member has folded the items under away in lists on this device, read
 *  from what the device kept the first time they're asked for. It's the same set until a fold
 *  changes it. */
export function foldedBy(memberId: string): ReadonlySet<string> {
  if (held?.memberId !== memberId) held = { memberId, folded: new Set(readFoldedItems(memberId)) };
  return held.folded;
}

/** Folds the items under an item away, or unfolds them if they're folded, and keeps which items
 *  are folded on this device: those of `items` that still have items under them. */
export function toggleFold(memberId: string, itemId: string, items: Iterable<Item>): void {
  const parents = new Set<string>();
  for (const { parentId } of items) if (parentId) parents.add(parentId);
  const folded = new Set([...foldedBy(memberId)].filter((id) => parents.has(id)));
  if (!folded.delete(itemId)) folded.add(itemId);
  held = { memberId, folded };
  void keepFoldedItems(memberId, [...folded]);
  for (const listener of listeners) listener();
}

/** Calls `listener` whenever a fold changes which items are folded, until the function it returns
 *  is called. */
export function onFoldsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
