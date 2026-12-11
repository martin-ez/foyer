import { timestampMs } from "@bufbuild/protobuf/wkt";
import { itemPageId } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { titleOf } from "../notebook/notes";
import { stickersOn } from "./sticker-layout";

/** A sticker on a page with the item it shows. */
export type Reference = { sticker: Sticker; item: Item };

/** The references on a free page, such as a note's page or a task's body page, that the member
 *  sees, in the order they stack: every sticker of an item they see, except those of the items
 *  under the page's item on its first page, which are there because they're under it. */
export function referencesOn(
  pageId: string,
  stickers: Iterable<Sticker>,
  items: ReadonlyMap<string, Item>,
): Reference[] {
  return stickersOn(pageId, stickers).flatMap((sticker) => {
    const item = items.get(sticker.itemId);
    if (!item || (item.parentId !== "" && pageId === itemPageId(item.parentId))) return [];
    return [{ sticker, item }];
  });
}

/** The tasks, events and notes the member could stick on a free page, whose titles, as `titleOf`
 *  names them, hold `search`, ignoring case, newest first and at most `limit` of them: those in the spaces given, other than
 *  the page's own item and the items already on the page. None until something is searched for. */
export function stickable(
  search: string,
  page: { pageId: string; itemId: string },
  known: {
    items: ReadonlyMap<string, Item>;
    stickers: ReadonlyMap<string, Sticker>;
    spaces: readonly { id: string }[];
  },
  limit = 5,
): Item[] {
  const wanted = search.trim().toLowerCase();
  if (wanted === "") return [];
  const spaceIds = new Set(known.spaces.map(({ id }) => id));
  const onPage = new Set(stickersOn(page.pageId, known.stickers.values()).map((s) => s.itemId));
  return [...known.items.values()]
    .filter(
      (item) =>
        item.id !== page.itemId &&
        !onPage.has(item.id) &&
        spaceIds.has(item.spaceId) &&
        titleOf(item).toLowerCase().includes(wanted),
    )
    .sort((a, b) => made(b) - made(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .slice(0, limit);
}

function made(item: Item): number {
  return item.createdAt ? timestampMs(item.createdAt) : 0;
}
