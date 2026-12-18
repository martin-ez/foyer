import {
  guidesNamed,
  imageStickerSize,
  isId,
  isIsoDate,
  isIsoMonth,
  isPageGuides,
  isWeekStart,
  itemPageId,
  type PageKindName,
  type StickerKindName,
  type StickerOnPage,
} from "@foyer/shared";
import {
  type PageCreate,
  type PageDelete,
  PageKind,
  type PageSetGuides,
} from "@foyer/shared/gen/foyer/page/v1/page_pb";
import type { Change } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { type Applied, isLater, type Setter } from "./changes";
import { type Buried, bury, inJson, joinPageSpace, nextSeq, type RowKey } from "./rows";
import { canSee } from "./spaces";
import { buryGroups } from "./text";

const pageKinds: Partial<Record<PageKind, PageKindName>> = {
  [PageKind.MONTH]: "month",
  [PageKind.WEEK]: "week",
  [PageKind.DAY]: "day",
  [PageKind.ITEM]: "item",
};

/** Creates a page the member can see: a calendar page, or a note's first page or a page added to
 *  it, with the guides it names. Creating one that exists, or
 *  was deleted, or whose item was deleted, has no effect, so offline devices write on the first. */
export function createPage(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  page: PageCreate,
): Applied {
  const kind = pageKinds[page.kind];
  if (!kind) return { refused: "A page must be a month, week, day or item page." };
  const problem = idProblem(kind, page);
  if (problem) return { refused: problem };
  if (!isSize(page.width) || !isSize(page.height)) {
    return { refused: "A page's width and height must be positive numbers of points." };
  }
  const key: RowKey = { kind: "page", id: page.pageId };
  const added = kind === "item" && page.pageId !== itemPageId(page.itemId);
  if (kind === "item") {
    const item = itemOf(sql, page.itemId);
    if (item === "deleted") return { seq: nextSeq(sql), changed: [], unchanged: [key] };
    if (!item || !canSee(sql, memberId, item.space_id)) return { refused: "There's no such item." };
    if (item.kind !== "note") {
      return { refused: "Only a note has pages: a task or an event opens as its document." };
    }
  }
  const [existing] = sql
    .exec<{ item_id: string | null }>("SELECT item_id FROM pages WHERE id = ?", page.pageId)
    .toArray();
  if (existing && added && existing.item_id !== page.itemId) {
    return { refused: "A page with this id already exists." };
  }
  if (existing || (added && pageWasDeleted(sql, page.pageId))) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `INSERT INTO pages (id, kind, item_id, width, height, created_by, created_at, seq, guides,
       guides_at, guides_change_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    page.pageId,
    kind,
    kind === "item" ? page.itemId : null,
    page.width,
    page.height,
    memberId,
    setter.at,
    seq,
    kind === "item" ? guidesNamed(page.guides) : "blank",
    setter.at,
    setter.changeId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Changes the guides printed on an item's page the member sees, unless a later change set them.
 *  Calendar pages print their own layouts, so theirs can't be changed. */
export function setPageGuides(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: PageSetGuides,
): Applied {
  const [page] = sql
    .exec<{ kind: string; guides_at: number; guides_change_id: string }>(
      "SELECT kind, guides_at, guides_change_id FROM pages WHERE id = ?",
      change.pageId,
    )
    .toArray();
  if (!page || !canSeePage(sql, memberId, change.pageId))
    return { refused: "There's no such page." };
  if (page.kind !== "item") return { refused: "A calendar page's guides can't be changed." };
  if (!isPageGuides(change.guides)) return { refused: "There are no such guides." };

  const key: RowKey = { kind: "page", id: change.pageId };
  if (!isLater(setter, { at: page.guides_at, changeId: page.guides_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE pages SET guides = ?, guides_at = ?, guides_change_id = ?, seq = ? WHERE id = ?",
    change.guides,
    setter.at,
    setter.changeId,
    seq,
    change.pageId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Deletes a page added to a note, with its ink, text and stickers, leaving tombstones for the
 *  members who saw them. A note's first page, and every other kind of page, can't be deleted.
 *  Deleting it again has no effect. */
export function deletePage(sql: SqlStorage, memberId: string, remove: PageDelete): Applied {
  const key: RowKey = { kind: "page", id: remove.pageId };
  const [page] = sql
    .exec<{ kind: string; item_id: string | null; item_kind: string | null }>(
      `SELECT pages.kind, pages.item_id, page_items.kind AS item_kind FROM pages ${joinPageSpace}
       WHERE pages.id = ?`,
      remove.pageId,
    )
    .toArray();
  if (!page || !canSeePage(sql, memberId, remove.pageId)) {
    if (!page && pageWasDeleted(sql, remove.pageId)) {
      return { seq: nextSeq(sql), changed: [], unchanged: [key] };
    }
    return { refused: "There's no such page." };
  }
  if (page.item_kind !== "note" || page.item_id === null) {
    return { refused: "Only a page added to a note can be deleted." };
  }
  if (remove.pageId === itemPageId(page.item_id)) {
    return { refused: "A note's first page can't be deleted." };
  }
  const seq = nextSeq(sql);
  return { seq, changed: buryPages(sql, [remove.pageId], seq), unchanged: [] };
}

/** Deletes pages with their ink, text and stickers, as part of change `seq`, leaving tombstones
 *  for the members who saw them. Returns the rows it deleted, other than the strokes. */
export function buryPages(sql: SqlStorage, pageIds: readonly string[], seq: number): RowKey[] {
  if (pageIds.length === 0) return [];
  const ids = JSON.stringify(pageIds);
  const pages = sql
    .exec<{ id: string; owner_id: string | null }>(
      `SELECT pages.id, spaces.owner_id FROM pages ${joinPageSpace} WHERE pages.id IN ${inJson}`,
      ids,
    )
    .toArray();
  const ownerOf = new Map(pages.map(({ id, owner_id }) => [id, owner_id]));
  const stickers = sql
    .exec<{ id: string; page_id: string }>(
      `DELETE FROM stickers WHERE page_id IN ${inJson} RETURNING id, page_id`,
      ids,
    )
    .toArray();
  const groups = sql
    .exec<{ id: string; page_id: string }>(
      `SELECT id, page_id FROM text_groups WHERE page_id IN ${inJson}`,
      ids,
    )
    .toArray();
  const text = pages.flatMap(({ id, owner_id }) =>
    buryGroups(
      sql,
      groups.filter(({ page_id }) => page_id === id).map((group) => group.id),
      owner_id,
      seq,
    ),
  );
  sql.exec(`DELETE FROM strokes WHERE page_id IN ${inJson}`, ids);
  sql.exec(`DELETE FROM pages WHERE id IN ${inJson}`, ids);
  const buried: Buried[] = [
    ...pages.map(({ id, owner_id }): Buried => ({ kind: "page", id, visibleTo: owner_id, seq })),
    ...stickers.map(
      ({ id, page_id }): Buried => ({
        kind: "sticker",
        id,
        visibleTo: ownerOf.get(page_id) ?? null,
        seq,
      }),
    ),
  ];
  bury(sql, buried);
  return [...buried.map(({ kind, id }): RowKey => ({ kind, id })), ...text];
}

/** How long a page's `changed_at` stays put after it moves on, so that someone writing on a page
 *  doesn't send it with every stroke. */
export const changedAtEvery = 5 * 60 * 1000;

/** The pages whose ink, text or stickers a change changes, read before it's applied, or none for
 *  any other kind of change. */
export function pagesWrittenOn(sql: SqlStorage, change: Change["change"]): string[] {
  const pagesOf = (query: string, ...bindings: string[]) =>
    sql
      .exec<{ page_id: string }>(query, ...bindings)
      .toArray()
      .map(({ page_id }) => page_id);
  const ofGroups = `SELECT DISTINCT page_id FROM text_groups WHERE id IN ${inJson}`;
  const groupOfBlock = "(SELECT group_id FROM text_blocks WHERE id = ?)";
  switch (change.case) {
    case "strokeAdd":
    case "stickerPlace":
    case "textGroupCreate":
      return [change.value.pageId];
    case "strokeErase": {
      const ids = JSON.stringify(change.value.strokeIds);
      return pagesOf(`SELECT DISTINCT page_id FROM strokes WHERE id IN ${inJson}`, ids);
    }
    case "stickerMove":
    case "stickerRemove":
      return pagesOf("SELECT page_id FROM stickers WHERE id = ?", change.value.stickerId);
    case "textGroupMove":
    case "textGroupResize":
    case "textGroupDelete":
    case "textBlockCreate":
      return pagesOf(ofGroups, JSON.stringify([change.value.groupId]));
    case "textBlockEdit":
    case "textBlockDelete":
      return pagesOf(
        `SELECT page_id FROM text_groups WHERE id = ${groupOfBlock}`,
        change.value.blockId,
      );
    case "textBlockMove":
      return pagesOf(
        `SELECT DISTINCT page_id FROM text_groups WHERE id = ? OR id = ${groupOfBlock}`,
        change.value.groupId,
        change.value.blockId,
      );
    default:
      return [];
  }
}

/** Moves on the `changed_at` of the pages a change wrote on to `now`, as part of change `seq`,
 *  unless it moved on less than `changedAtEvery` ago. Returns the pages it moved on. */
export function markWrittenOn(
  sql: SqlStorage,
  pageIds: readonly string[],
  seq: number,
  now: number,
): RowKey[] {
  if (pageIds.length === 0) return [];
  return sql
    .exec<{ id: string }>(
      `UPDATE pages SET changed_at = ?, seq = ?
       WHERE id IN ${inJson} AND (changed_at IS NULL OR changed_at <= ?) RETURNING id`,
      now,
      seq,
      JSON.stringify(pageIds),
      now - changedAtEvery,
    )
    .toArray()
    .map(({ id }): RowKey => ({ kind: "page", id }));
}

/** The stickers on a page, as placing the next one needs them: a picture's with the height its
 *  shape and caption give it. */
export function stickersOnPage(sql: SqlStorage, pageId: string): StickerOnPage[] {
  return sql
    .exec<{
      x: number;
      y: number;
      kind: StickerKindName | "image";
      caption: string;
      image_width: number;
      image_height: number;
    }>(
      "SELECT x, y, kind, caption, image_width, image_height FROM stickers WHERE page_id = ?",
      pageId,
    )
    .toArray()
    .map(({ x, y, kind, caption, image_width, image_height }) =>
      kind === "image"
        ? {
            x,
            y,
            kind: null,
            height: imageStickerSize({ width: image_width, height: image_height }, caption !== "")
              .height,
          }
        : { x, y, kind },
    );
}

/** Whether a member can see a page, from its id, even before it's made: every member sees calendar
 *  pages, and only the members who see an item's space see its pages. A page added to a note is
 *  seen once it's made. */
export function canSeePage(sql: SqlStorage, memberId: string, pageId: string): boolean {
  if (isId(pageId)) {
    const [page] = sql
      .exec<{ space_id: string | null }>(
        `SELECT page_items.space_id FROM pages ${joinPageSpace} WHERE pages.id = ?`,
        pageId,
      )
      .toArray();
    return typeof page?.space_id === "string" && canSee(sql, memberId, page.space_id);
  }
  const [kind = "", ...rest] = pageId.split(":");
  const named = rest.join(":");
  switch (kind) {
    case "month":
      return isIsoMonth(named);
    case "week":
      return isWeekStart(named);
    case "day":
      return isIsoDate(named);
    case "item": {
      const item = isId(named) && pageId === itemPageId(named) ? itemOf(sql, named) : null;
      return typeof item === "object" && item !== null && canSee(sql, memberId, item.space_id);
    }
    default:
      return false;
  }
}

function itemOf(
  sql: SqlStorage,
  itemId: string,
): { kind: string; space_id: string } | "deleted" | null {
  const [item] = sql
    .exec<{ kind: string; space_id: string }>(
      "SELECT kind, space_id FROM items WHERE id = ?",
      itemId,
    )
    .toArray();
  if (item) return item;
  const deleted = sql
    .exec("SELECT 1 FROM tombstones WHERE kind = 'item' AND id = ?", itemId)
    .toArray().length;
  return deleted > 0 ? "deleted" : null;
}

function pageWasDeleted(sql: SqlStorage, pageId: string): boolean {
  return (
    sql.exec("SELECT 1 FROM tombstones WHERE kind = 'page' AND id = ?", pageId).toArray().length > 0
  );
}

function idProblem(kind: PageKindName, page: PageCreate): string | null {
  if (kind !== "item" && page.itemId !== "") return "Only item pages have an item.";
  const namedBy = (isDate: (value: string) => boolean) =>
    page.pageId.startsWith(`${kind}:`) && isDate(page.pageId.slice(kind.length + 1));
  switch (kind) {
    case "month":
      return namedBy(isIsoMonth)
        ? null
        : "A month's page must be named by its month, as in “month:2026-11”.";
    case "week":
      return namedBy(isWeekStart)
        ? null
        : "A week's page must be named by its Monday, as in “week:2026-11-16”.";
    case "day":
      return namedBy(isIsoDate)
        ? null
        : "A day's page must be named by its date, as in “day:2026-11-14”.";
    case "item":
      return isId(page.itemId) && (page.pageId === itemPageId(page.itemId) || isId(page.pageId))
        ? null
        : "An item's first page must be named by its item, as in “item:<item id>”, and a page added to a note by a UUID version 7.";
  }
}

function isSize(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}
