import {
  type DayShowing,
  dayPageId,
  daysShowing,
  layOutDayPage,
  minutesOf,
  newId,
  type OnCalendar,
  type PageSize,
  type PlacedSticker,
  planCalendarStickers,
  takesCalendarStickers,
  zoneClock,
} from "@foyer/shared";
import type { Setter } from "./changes";
import { storedEventTime } from "./events";
import { inJson, nextSeq, type RowKey } from "./rows";

type ItemRow = {
  id: string;
  kind: "task" | "event" | "note";
  date: string | null;
  time: string | null;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: number | null;
  ends_at: number | null;
  time_zone: string | null;
  repeat: string | null;
  space_id: string;
  created_by: string | null;
};

type StickerRow = {
  id: string;
  page_id: string;
  item_id: string;
  kind: "task" | "event" | "note";
  x: number;
  y: number;
  height: number;
  occurrence: string;
};

/** Keeps items' calendar stickers on the days they show on, by `planCalendarStickers`, then lays
 *  out again every day page that changed, and the `dayPages` given, by `layOutDay`, all in one
 *  change by `setter`, returning the rows it changed. An item's stickers are placed by `actor`, or
 *  if null, by the holder of an event's Google calendar or the item's creator; those it moves on a
 *  day page around them, by whoever dated their own items. */
export function settleCalendarStickers(
  sql: SqlStorage,
  itemIds: Iterable<string>,
  setter: Setter,
  actor: string | null,
  dayPages: Iterable<string> = [],
): RowKey[] {
  const changed: RowKey[] = [];
  let seq: number | null = null;
  const nextOnce = () => {
    seq ??= nextSeq(sql);
    return seq;
  };
  const known = new Known(sql);
  const items = known.load([...new Set(itemIds)]);
  const touched = new Set([...dayPages].filter(takesCalendarStickers));
  for (const item of items) {
    const days = known.daysOf(item.id) ?? [];
    const pageIds = days.map(({ date }) => dayPageId(date));
    const stickers = stickersOf(sql, item.id, pageIds);
    known.load(stickers.map(({ itemId }) => itemId));
    const plan = planCalendarStickers({
      itemId: item.id,
      kind: item.kind === "event" ? "event" : "task",
      days,
      kept: item.repeat === null ? new Set() : ticked(sql, item.id),
      stickers,
      pages: pagesAmong(sql, pageIds),
      daysOf: (itemId) => known.daysOf(itemId),
    });
    for (const pageId of pageIds) touched.add(pageId);
    const { place, move, remove } = plan;
    if (plan.pages.length + place.length + move.length + remove.length === 0) continue;
    const member = actor ?? memberFor(sql, item);
    for (const page of plan.pages) {
      sql.exec(
        `INSERT INTO pages (id, kind, width, height, created_by, created_at, seq)
         VALUES (?, 'day', ?, ?, ?, ?, ?)`,
        page.pageId,
        page.size.width,
        page.size.height,
        member,
        setter.at,
        nextOnce(),
      );
      changed.push({ kind: "page", id: page.pageId });
    }
    for (const sticker of place) {
      sql.exec(
        `INSERT INTO stickers (id, page_id, x, y, height, kind, item_id, occurrence, placed_at,
           placed_change_id, placed_by, seq)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        sticker.stickerId,
        sticker.pageId,
        sticker.x,
        sticker.y,
        sticker.height,
        item.kind,
        item.id,
        sticker.occurrence,
        setter.at,
        setter.changeId,
        member,
        nextOnce(),
      );
      changed.push({ kind: "sticker", id: sticker.stickerId });
    }
    for (const sticker of move) {
      updateSticker(sql, sticker.stickerId, sticker, setter, member, nextOnce());
      changed.push({ kind: "sticker", id: sticker.stickerId });
    }
    const removed = new Set(remove);
    for (const sticker of stickers.filter(({ id }) => removed.has(id))) {
      touched.add(sticker.pageId);
      sql.exec("DELETE FROM stickers WHERE id = ?", sticker.id);
      sql.exec(
        "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('sticker', ?, NULL, ?)",
        sticker.id,
        nextOnce(),
      );
      changed.push({ kind: "sticker", id: sticker.id });
    }
  }
  for (const pageId of touched) {
    for (const { sticker, spot } of layOutAgain(sql, pageId, known)) {
      const item = known.item(sticker.itemId);
      const member = item ? memberFor(sql, item) : (actor ?? firstMember(sql));
      updateSticker(sql, sticker.id, spot, setter, member, nextOnce());
      changed.push({ kind: "sticker", id: sticker.id });
    }
  }
  return changed;
}

/** Places and lays out the calendar stickers of every dated task and event that the household
 *  holds, as the shared rules place them now. */
export function placeAllCalendarStickers(storage: DurableObjectStorage): void {
  const { sql } = storage;
  const dated = sql
    .exec<{ id: string }>(
      `SELECT id FROM items
       WHERE kind IN ('task', 'event')
         AND (date IS NOT NULL OR starts_on IS NOT NULL OR starts_at IS NOT NULL)
       ORDER BY id`,
    )
    .toArray()
    .map(({ id }) => id);
  const dayPages = sql
    .exec<{ id: string }>("SELECT id FROM pages WHERE kind = 'day' ORDER BY id")
    .toArray()
    .map(({ id }) => id);
  settleCalendarStickers(sql, dated, { at: Date.now(), changeId: newId() }, null, dayPages);
}

/** The ids of the items whose stickers some rows are, or which they are. */
export function itemsOfRows(sql: SqlStorage, rows: readonly RowKey[]): string[] {
  const items = rows.filter(({ kind }) => kind === "item").map(({ id }) => id);
  const stickers = rows.filter(({ kind }) => kind === "sticker").map(({ id }) => id);
  if (stickers.length === 0) return items;
  const itemOf = new Map(
    sql
      .exec<{ id: string; item_id: string }>(
        `SELECT id, item_id FROM stickers WHERE id IN ${inJson}`,
        JSON.stringify(stickers),
      )
      .toArray()
      .map(({ id, item_id }) => [id, item_id]),
  );
  for (const id of stickers) {
    const item = itemOf.get(id);
    if (item) items.push(item);
  }
  return items;
}

/** The day pages that hold calendar stickers of some items, or some stickers, so that they can be
 *  laid out again once those are gone, such as when an event is deleted with its stickers. */
export function dayPagesHolding(
  sql: SqlStorage,
  itemIds: readonly string[],
  stickerIds: readonly string[] = [],
): string[] {
  if (itemIds.length + stickerIds.length === 0) return [];
  return sql
    .exec<{ page_id: string }>(
      `SELECT DISTINCT page_id FROM stickers
       WHERE occurrence IS NOT NULL AND (item_id IN ${inJson} OR id IN ${inJson})`,
      JSON.stringify(itemIds),
      JSON.stringify(stickerIds),
    )
    .toArray()
    .map(({ page_id }) => page_id)
    .filter(takesCalendarStickers);
}

/** The stickers on a day page that aren't where the shared rules lay them out, with their spots. */
function layOutAgain(sql: SqlStorage, pageId: string, known: Known) {
  const [page] = sql
    .exec<{ width: number; height: number }>("SELECT width, height FROM pages WHERE id = ?", pageId)
    .toArray();
  if (!page) return [];
  const stickers = sql
    .exec<StickerRow>(
      `SELECT id, page_id, item_id, kind, x, y, height, occurrence FROM stickers
       WHERE occurrence IS NOT NULL
         AND item_id IN (SELECT item_id FROM stickers WHERE page_id = ?)
       ORDER BY placed_at, id`,
      pageId,
    )
    .toArray()
    .map(placedSticker);
  known.load(stickers.map(({ itemId }) => itemId));
  return layOutDayPage(pageId, page, stickers, (itemId) => known.daysOf(itemId));
}

/** The items settling reads, each read once, with the days each shows on. */
class Known {
  readonly #sql: SqlStorage;
  readonly #items = new Map<string, ItemRow | null>();
  readonly #days = new Map<string, readonly DayShowing[]>();

  constructor(sql: SqlStorage) {
    this.#sql = sql;
  }

  /** Reads the items among some that haven't been read yet, and returns those that exist. */
  load(itemIds: readonly string[]): ItemRow[] {
    const unread = [...new Set(itemIds)].filter((id) => !this.#items.has(id));
    const read = itemsAmong(this.#sql, unread);
    for (const id of unread) this.#items.set(id, read.get(id) ?? null);
    return itemIds.flatMap((id) => this.#items.get(id) ?? []);
  }

  item(itemId: string): ItemRow | null {
    return this.#items.get(itemId) ?? null;
  }

  daysOf(itemId: string): readonly DayShowing[] | null {
    const item = this.item(itemId);
    if (!item) return null;
    const known = this.#days.get(itemId);
    if (known) return known;
    const days = daysOf(item);
    this.#days.set(itemId, days);
    return days;
  }
}

/** The days an item shows on: a task's at its time on its date, and an event's in its calendar's
 *  time zone. */
function daysOf(item: ItemRow): DayShowing[] {
  if (item.kind === "note") return [];
  return daysShowing(onCalendarOf(item), zoneClock(item.time_zone ?? "UTC"));
}

function onCalendarOf(item: ItemRow): OnCalendar {
  const time = item.kind === "event" ? storedEventTime(item) : null;
  if (time) return { kind: "event", time };
  return {
    kind: "task",
    date: item.kind === "task" ? item.date : null,
    time: item.time === null ? null : minutesOf(item.time),
  };
}

function updateSticker(
  sql: SqlStorage,
  stickerId: string,
  spot: { x: number; y: number; height: number; occurrence?: string },
  setter: Setter,
  member: string,
  seq: number,
): void {
  sql.exec(
    `UPDATE stickers SET x = ?, y = ?, height = ?, occurrence = coalesce(?, occurrence),
       placed_at = ?, placed_change_id = ?, placed_by = ?, seq = ?
     WHERE id = ?`,
    spot.x,
    spot.y,
    spot.height,
    spot.occurrence ?? null,
    setter.at,
    setter.changeId,
    member,
    seq,
    stickerId,
  );
}

function ticked(sql: SqlStorage, itemId: string): Set<string> {
  return new Set(
    sql
      .exec<{ occurrence: string }>(
        "SELECT occurrence FROM completions WHERE item_id = ? AND occurrence != ''",
        itemId,
      )
      .toArray()
      .map(({ occurrence }) => occurrence),
  );
}

function itemsAmong(sql: SqlStorage, itemIds: readonly string[]): Map<string, ItemRow> {
  if (itemIds.length === 0) return new Map();
  const items = sql
    .exec<ItemRow>(
      `SELECT items.id, items.kind, items.date, items.time, items.starts_on, items.ends_on,
         items.starts_at, items.ends_at, space_calendars.time_zone, items.repeat, items.space_id,
         items.created_by
       FROM items LEFT JOIN space_calendars ON space_calendars.space_id = items.space_id
       WHERE items.id IN ${inJson}
       ORDER BY items.id`,
      JSON.stringify(itemIds),
    )
    .toArray();
  return new Map(items.map((item) => [item.id, item]));
}

/** An item's stickers on calendar pages, and the other stickers on the day pages it shows on. */
function stickersOf(sql: SqlStorage, itemId: string, pageIds: readonly string[]): PlacedSticker[] {
  return sql
    .exec<StickerRow>(
      `SELECT id, page_id, item_id, kind, x, y, height, occurrence FROM stickers
       WHERE (item_id = ? AND occurrence IS NOT NULL)
         OR (page_id IN ${inJson} AND occurrence IS NOT NULL)
       ORDER BY placed_at, id`,
      itemId,
      JSON.stringify(pageIds),
    )
    .toArray()
    .map(placedSticker);
}

function placedSticker(row: StickerRow): PlacedSticker {
  return {
    id: row.id,
    pageId: row.page_id,
    itemId: row.item_id,
    kind: row.kind,
    x: row.x,
    y: row.y,
    height: row.height,
    occurrence: row.occurrence,
  };
}

function pagesAmong(sql: SqlStorage, pageIds: readonly string[]): Map<string, PageSize> {
  if (pageIds.length === 0) return new Map();
  return new Map(
    sql
      .exec<{ id: string; width: number; height: number }>(
        `SELECT id, width, height FROM pages WHERE id IN ${inJson}`,
        JSON.stringify(pageIds),
      )
      .toArray()
      .map(({ id, width, height }) => [id, { width, height }]),
  );
}

/** The member the household acts for when it places an item's stickers without a member's change:
 *  the holder of an event's Google calendar, or else the item's creator, or else the holder of its
 *  space's calendar, or else the member who joined first. */
export function memberFor(
  sql: SqlStorage,
  item: { kind: string; space_id: string; created_by: string | null },
): string {
  const [holder] = sql
    .exec<{ member_id: string }>(
      "SELECT member_id FROM space_calendars WHERE space_id = ?",
      item.space_id,
    )
    .toArray();
  if (item.kind === "event" && holder) return holder.member_id;
  if (item.created_by) return item.created_by;
  if (holder) return holder.member_id;
  return firstMember(sql);
}

function firstMember(sql: SqlStorage): string {
  return sql.exec<{ id: string }>("SELECT id FROM members ORDER BY joined_at, id LIMIT 1").one().id;
}
