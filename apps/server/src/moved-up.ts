import {
  itemPageId,
  newId,
  noteHeadRoom,
  type PageSize,
  pageSizeFor,
  type StickerKindName,
  stickerSpotOnPage,
} from "@foyer/shared";
import { memberFor } from "./calendar-stickers";
import { stickersOnPage } from "./pages";
import type { RowKey } from "./rows";
import { keepOnePlace } from "./stickers";

/** An item a delete moved up, out from under the item deleted. */
export type MovedUp = { id: string; kind: StickerKindName; created_by: string | null };

/** Who places the stickers of the items a delete moves up, and when, by the household's clock: the
 *  member who deleted their parent, or if null, the member the household acts for. */
export type Placer = { by: string | null; at: number };

/** Gives each item moved up under a note one sticker on its first page, made if need be: one it has
 *  there, or a new one below the page's stickers and head but not its writing. Items moved under a
 *  task or an event, or to the top of their space, get none. Returns the rows changed, in `seq`. */
export function stickMovedUp(
  sql: SqlStorage,
  moved: readonly MovedUp[],
  to: { spaceId: string; parentId: string | null },
  placer: Placer,
  seq: number,
): RowKey[] {
  const { parentId } = to;
  if (parentId === null) return [];
  const changeId = newId();
  const pageId = itemPageId(parentId);
  const [parent] = sql
    .exec<{ kind: string }>("SELECT kind FROM items WHERE id = ?", parentId)
    .toArray();
  if (parent?.kind !== "note") return [];
  return moved.flatMap((item): RowKey[] => {
    if (isStuckOn(sql, pageId, item.id)) return keepOnePlace(sql, item.id, seq);
    const by = placer.by ?? memberFor(sql, { ...item, space_id: to.spaceId });
    const [made] = sql
      .exec<PageSize>("SELECT width, height FROM pages WHERE id = ?", pageId)
      .toArray();
    const size = made ?? pageSizeFor("item");
    const at = stickerSpotOnPage(size, stickersOnPage(sql, pageId), item.kind, {
      top: noteHeadRoom,
    });
    const changed: RowKey[] = [];
    if (!made) {
      sql.exec(
        `INSERT INTO pages (id, kind, item_id, width, height, created_by, created_at, seq)
         VALUES (?, 'item', ?, ?, ?, ?, ?, ?)`,
        pageId,
        parentId,
        size.width,
        size.height,
        by,
        placer.at,
        seq,
      );
      changed.push({ kind: "page", id: pageId });
    }
    const stickerId = newId();
    sql.exec(
      `INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id,
         placed_by, seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      stickerId,
      pageId,
      at.x,
      at.y,
      item.kind,
      item.id,
      placer.at,
      changeId,
      by,
      seq,
    );
    changed.push({ kind: "sticker", id: stickerId });
    return changed;
  });
}

function isStuckOn(sql: SqlStorage, pageId: string, itemId: string): boolean {
  return (
    sql
      .exec("SELECT 1 FROM stickers WHERE page_id = ? AND item_id = ? LIMIT 1", pageId, itemId)
      .toArray().length > 0
  );
}
