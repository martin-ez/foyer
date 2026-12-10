import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Opened } from "./layers";

/** What a view's address says of the layers in front of it, beside the view's own parameters: the
 *  item each one holds, bottom to top, as `?open=<id>&open=<id>`. */
export type LayersParams = { open?: string | string[] };

/** The layer `item` opens in: a task's or an event's own page, or for a note, its space's notebook
 *  at the note's first page. */
export function openedFor(item: Item): Opened {
  return item.kind === ItemKind.NOTE
    ? { kind: "notebook", spaceId: item.spaceId, noteId: item.id }
    : { kind: "item", itemId: item.id };
}

/** The item `opened` holds, which names its layer in the address. */
export function itemIn(opened: Opened): string {
  return opened.kind === "item" ? opened.itemId : opened.noteId;
}

/** The items the address's `params` name as open in front of its view, bottom to top. */
export function openIn(params: LayersParams): string[] {
  const open = params.open ?? [];
  return (Array.isArray(open) ? open : [open]).filter((id) => id !== "");
}

/** The address's parameters for layers holding the items `ids`, bottom to top: none without any. */
export function layersParams(ids: readonly string[]): { open: string[] | undefined } {
  return { open: ids.length > 0 ? [...ids] : undefined };
}

/** Whether `a` and `b` name the same items in the same order. */
export function sameOpen(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** The layers that open again for the items `ids`, bottom to top, leaving out those not among
 *  `items`, the ones the member sees. */
export function reopened(ids: readonly string[], items: ReadonlyMap<string, Item>): Opened[] {
  return ids.flatMap((id) => {
    const item = items.get(id);
    return item ? [openedFor(item)] : [];
  });
}
