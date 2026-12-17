import { timestampMs } from "@bufbuild/protobuf/wkt";
import { itemPageId } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { titleOf } from "../notebook/notes";
import type { OffPage } from "./peeling";
import { stickersOn } from "./sticker-layout";

/** What letting go of an item's sticker off a free page, such as a note's page, does: on the first
 *  page of the item it's under, the sticker is its place there and springs back, and anywhere else
 *  it's a reference, which peels off. One the member can't see stays on. */
export function offFreePage(pageId: string, item: Item | undefined): OffPage {
  if (!item) return "stays on";
  return item.parentId !== "" && pageId === itemPageId(item.parentId) ? "springs back" : "peels";
}

/** The tasks, events and notes the member could stick on a free page, whose names hold `search`,
 *  ignoring case, newest first and at most `limit` of them: those in the spaces given, other than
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
