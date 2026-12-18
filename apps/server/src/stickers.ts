import {
  calendarPageOf,
  imageCaptionProblem,
  isId,
  itemPageId,
  showsDay,
  takesCalendarStickers,
} from "@foyer/shared";
import {
  StickerKind,
  type StickerMove,
  type StickerPlace,
  type StickerRemove,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type Applied, isLater, type Setter } from "./changes";
import { imageShownBy } from "./images";
import { findItem, type ItemKindName } from "./items";
import { canSeePage } from "./pages";
import { bury, inJson, joinPageSpace, nextSeq, type RowKey } from "./rows";
import { canSee } from "./spaces";

const stickerKinds: Partial<Record<StickerKind, ItemKindName>> = {
  [StickerKind.TASK]: "task",
  [StickerKind.EVENT]: "event",
  [StickerKind.NOTE]: "note",
};

type PageRow = {
  id: string;
  kind: string;
  item_id: string | null;
  width: number;
  height: number;
};

/** Places a sticker for an item on a page, where the member sees both and its corner is on it: a
 *  day's page takes those on its day, a week's or a month's none, and a free page any item. Only
 *  one stays on the item's parent's first page, as `keepOnePlace` says. A picture's sticker goes on
 *  a note's page, as `placePicture` says. */
export function placeSticker(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  sticker: StickerPlace,
): Applied {
  if (!isId(sticker.stickerId)) return { refused: "A sticker's id must be a UUID version 7." };
  if (sticker.kind === StickerKind.IMAGE) return placePicture(sql, memberId, setter, sticker);
  const kind = stickerKinds[sticker.kind];
  if (!kind) return { refused: "A sticker must be a task's, an event's, a note's or a picture's." };
  if (sticker.imageId !== "" || sticker.caption !== "") {
    return { refused: "Only a picture's sticker shows an image and a caption." };
  }
  if (stickerExisted(sql, sticker.stickerId)) {
    return { refused: "A sticker with this id already exists." };
  }
  const [page] = sql
    .exec<PageRow>(
      "SELECT id, kind, item_id, width, height FROM pages WHERE id = ?",
      sticker.pageId,
    )
    .toArray();
  if (!page || !canSeePage(sql, memberId, page.id)) return { refused: "There's no such page." };
  const onCalendar = calendarPageOf(page.id) !== null;
  const dayProblem = occurrenceProblem(page.id, sticker.occurrence);
  if (dayProblem) return { refused: dayProblem };
  if (onCalendar && !takesCalendarStickers(page.id)) {
    return {
      refused: "A week's or a month's page takes no stickers: they go on their day's page.",
    };
  }
  if (onCalendar && sticker.occurrence === "") return { refused: calendarNeedsDay };
  const item = findItem(sql, sticker.itemId);
  if (!item || !canSee(sql, memberId, item.spaceId)) return { refused: "There's no such item." };
  if (item.kind !== kind) return { refused: "A sticker must be of the same kind as its item." };
  if (onCalendar && kind === "note") {
    return { refused: "Only tasks and events go on calendar pages for now." };
  }
  if (!isOnPage(sticker, page)) return { refused: offPage };

  const seq = nextSeq(sql);
  sql.exec(
    `INSERT INTO stickers (id, page_id, x, y, kind, item_id, occurrence, placed_at,
       placed_change_id, placed_by, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    sticker.stickerId,
    page.id,
    sticker.x,
    sticker.y,
    kind,
    sticker.itemId,
    onCalendar ? sticker.occurrence : null,
    setter.at,
    setter.changeId,
    memberId,
    seq,
  );
  const key: RowKey = { kind: "sticker", id: sticker.stickerId };
  const peeled = keepOnePlace(sql, sticker.itemId, seq).filter(({ id }) => id !== key.id);
  return { seq, changed: [key, ...peeled], unchanged: [] };
}

/** Places a picture's sticker on a note's page the member sees, showing an image uploaded for that
 *  page that no other sticker shows, with its caption trimmed. It takes the picture's size from its
 *  file. */
function placePicture(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  sticker: StickerPlace,
): Applied {
  if (sticker.itemId !== "") return { refused: "A picture's sticker links to no item." };
  if (sticker.occurrence !== "") return { refused: "A picture's sticker is on no day." };
  const caption = sticker.caption.trim();
  const captionProblem = imageCaptionProblem(caption);
  if (captionProblem) return { refused: captionProblem };
  if (stickerExisted(sql, sticker.stickerId)) {
    return { refused: "A sticker with this id already exists." };
  }
  const [page] = sql
    .exec<PageRow & { item_kind: string | null }>(
      `SELECT pages.id, pages.kind, pages.item_id, pages.width, pages.height,
         items.kind AS item_kind
       FROM pages LEFT JOIN items ON items.id = pages.item_id WHERE pages.id = ?`,
      sticker.pageId,
    )
    .toArray();
  if (!page || !canSeePage(sql, memberId, page.id)) return { refused: "There's no such page." };
  if (page.item_kind !== "note") return { refused: "A picture goes only on a note's page." };
  const [image] = sql
    .exec<{ width: number; height: number }>(
      "SELECT width, height FROM image_files WHERE id = ? AND page_id = ?",
      sticker.imageId,
      page.id,
    )
    .toArray();
  if (!image) return { refused: "This picture hasn't been uploaded for this page." };
  if (imageShownBy(sql, sticker.imageId)) {
    return { refused: "This picture already shows on another sticker." };
  }
  if (!isOnPage(sticker, page)) return { refused: offPage };

  const seq = nextSeq(sql);
  sql.exec(
    `INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id,
       placed_by, seq, image_id, caption, image_width, image_height)
     VALUES (?, ?, ?, ?, 'image', NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
    sticker.stickerId,
    page.id,
    sticker.x,
    sticker.y,
    setter.at,
    setter.changeId,
    memberId,
    seq,
    sticker.imageId,
    caption,
    image.width,
    image.height,
  );
  sql.exec("UPDATE image_files SET unshown_since = NULL WHERE id = ?", sticker.imageId);
  return { seq, changed: [{ kind: "sticker", id: sticker.stickerId }], unchanged: [] };
}

/** Keeps one sticker of an item on its parent's first page, its place there, the one placed
 *  earliest and then with the smallest id, and peels the others off as change `seq`, since two
 *  devices out of touch can each place one. Returns the stickers peeled off. */
export function keepOnePlace(sql: SqlStorage, itemId: string, seq: number): RowKey[] {
  const [item] = sql
    .exec<{ parent_id: string | null }>("SELECT parent_id FROM items WHERE id = ?", itemId)
    .toArray();
  if (!item?.parent_id) return [];
  const others = sql
    .exec<{ id: string; owner_id: string | null }>(
      `SELECT stickers.id, spaces.owner_id FROM stickers
       JOIN pages ON pages.id = stickers.page_id ${joinPageSpace}
       WHERE stickers.item_id = ? AND stickers.page_id = ?
       ORDER BY stickers.placed_at, stickers.id LIMIT -1 OFFSET 1`,
      itemId,
      itemPageId(item.parent_id),
    )
    .toArray();
  if (others.length === 0) return [];
  sql.exec(
    `DELETE FROM stickers WHERE id IN ${inJson}`,
    JSON.stringify(others.map(({ id }) => id)),
  );
  bury(
    sql,
    others.map(({ id, owner_id }) => ({ kind: "sticker", id, visibleTo: owner_id, seq })),
  );
  return others.map(({ id }): RowKey => ({ kind: "sticker", id }));
}

/** Moves a sticker within its page and brings it to the top, unless a later move or placing won,
 *  and on a calendar page to the day it names, if any. Only a member who sees its item can move it,
 *  and any member who sees its page a picture's. Moving a removed sticker has no effect. */
export function moveSticker(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  move: StickerMove,
): Applied {
  const found = stickerFor(sql, memberId, move.stickerId, "move");
  if ("refused" in found || "removed" in found) return found.applied;
  const { sticker } = found;
  if (!isOnPage(move, sticker)) return { refused: offPage };
  const dayProblem = occurrenceProblem(sticker.page_id, move.occurrence);
  if (dayProblem) return { refused: dayProblem };

  const key: RowKey = { kind: "sticker", id: move.stickerId };
  if (!isLater(setter, { at: sticker.placed_at, changeId: sticker.placed_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE stickers SET x = ?, y = ?, occurrence = coalesce(?, occurrence), placed_at = ?,
       placed_change_id = ?, placed_by = ?, seq = ?
     WHERE id = ?`,
    move.x,
    move.y,
    move.occurrence === "" ? null : move.occurrence,
    setter.at,
    setter.changeId,
    memberId,
    seq,
    move.stickerId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Peels a sticker off its page, leaving a tombstone that the members who see the page receive.
 *  Only a member who sees its item can remove it, and any member who sees its page a picture's. A
 *  task's sticker stays on its parent's first page. Removing it again has no effect. */
export function removeSticker(sql: SqlStorage, memberId: string, remove: StickerRemove): Applied {
  const found = stickerFor(sql, memberId, remove.stickerId, "remove");
  if ("refused" in found || "removed" in found) return found.applied;
  const { sticker } = found;
  const onItsPlace =
    sticker.page_item_id !== null &&
    sticker.page_item_id === sticker.item_parent_id &&
    sticker.page_id === itemPageId(sticker.page_item_id);
  if (sticker.kind === "task" && onItsPlace) {
    return {
      refused:
        "A task's sticker stays on its parent note's first page until the task is deleted or moved.",
    };
  }

  const seq = nextSeq(sql);
  sql.exec("DELETE FROM stickers WHERE id = ?", remove.stickerId);
  sql.exec(
    "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('sticker', ?, ?, ?)",
    remove.stickerId,
    sticker.page_owner_id,
    seq,
  );
  return { seq, changed: [{ kind: "sticker", id: remove.stickerId }], unchanged: [] };
}

type StickerRow = {
  page_id: string;
  page_item_id: string | null;
  item_parent_id: string | null;
  kind: ItemKindName | "image";
  width: number;
  height: number;
  item_space_id: string | null;
  page_owner_id: string | null;
  placed_at: number;
  placed_change_id: string;
};

type Found =
  | { sticker: StickerRow }
  | { removed: true; applied: Applied }
  | { refused: true; applied: Applied };

function stickerFor(
  sql: SqlStorage,
  memberId: string,
  stickerId: string,
  action: "move" | "remove",
): Found {
  const [sticker] = sql
    .exec<StickerRow>(
      `SELECT stickers.page_id, pages.item_id AS page_item_id, items.parent_id AS item_parent_id,
         stickers.kind,
         pages.width, pages.height, items.space_id AS item_space_id,
         spaces.owner_id AS page_owner_id, stickers.placed_at, stickers.placed_change_id
       FROM stickers
       LEFT JOIN items ON items.id = stickers.item_id
       JOIN pages ON pages.id = stickers.page_id ${joinPageSpace}
       WHERE stickers.id = ?`,
      stickerId,
    )
    .toArray();
  if (!sticker || !canSeePage(sql, memberId, sticker.page_id)) {
    const removed =
      sql.exec("SELECT 1 FROM tombstones WHERE kind = 'sticker' AND id = ?", stickerId).toArray()
        .length > 0;
    const key: RowKey = { kind: "sticker", id: stickerId };
    if (removed)
      return { removed: true, applied: { seq: nextSeq(sql), changed: [], unchanged: [key] } };
    return { refused: true, applied: { refused: "There's no such sticker." } };
  }
  if (sticker.item_space_id !== null && !canSee(sql, memberId, sticker.item_space_id)) {
    const refused = `Only someone who can see what's on a sticker can ${action} it.`;
    return { refused: true, applied: { refused } };
  }
  return { sticker };
}

function stickerExisted(sql: SqlStorage, stickerId: string): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM stickers WHERE id = ? UNION ALL SELECT 1 FROM tombstones WHERE kind = 'sticker' AND id = ?",
        stickerId,
        stickerId,
      )
      .toArray().length > 0
  );
}

const offPage = "A sticker's top-left corner must be on its page.";

const calendarNeedsDay = "A sticker on a calendar page must say which day it's on.";

function occurrenceProblem(pageId: string, occurrence: string): string | null {
  if (occurrence === "") return null;
  if (!calendarPageOf(pageId)) return "Only a sticker on a calendar page is on a day.";
  return showsDay(pageId, occurrence) ? null : "A sticker must be on a day its page shows.";
}

function isOnPage(at: { x: number; y: number }, page: { width: number; height: number }): boolean {
  return (
    Number.isFinite(at.x) &&
    Number.isFinite(at.y) &&
    at.x >= 0 &&
    at.y >= 0 &&
    at.x <= page.width &&
    at.y <= page.height
  );
}
