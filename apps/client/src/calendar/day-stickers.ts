import { create } from "@bufbuild/protobuf";
import {
  a4Portrait,
  calendarPageOf,
  dayColumn,
  dayPageId,
  dayTimeline,
  heightOfTime,
  inHead,
  monthLayout,
  monthPageSize,
  monthSquare,
  type PageSize,
  takesCalendarStickers,
  weekLayout,
  weekPageSize,
} from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerSchema } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { minutesIntoLocalDay } from "../page/calendar-date";
import type { PageInBox } from "../page/page-in-box";
import type { Point } from "../page/sheet-camera";
import { tickable } from "../tasks/task-lists";
import { timeOf } from "./events";

/** A sticker as it's drawn: where its top-left corner is, and how far down an event's runs, or
 *  null for its kind's own height. */
export type DrawnSticker = { at: Point; reach: number | null };

/** A sticker of another page shown on a page, where it's drawn there: a day's on its week's or its
 *  month's page. It can be tapped and ticked there, but not moved. */
export type BorrowedSticker = { sticker: Sticker; reach: number | null };

/** Where a sticker is drawn on its page: on a day's timeline, an event this device sees runs from
 *  its start to its end by this device's clock, and any other sits where the household put it,
 *  down the height it gave; anywhere else, a sticker sits where it is. */
export function drawnOnPage(
  sticker: Sticker,
  item: Item | undefined,
  page: PageSize = a4Portrait,
): DrawnSticker {
  const at = { x: sticker.x, y: sticker.y };
  if (!takesCalendarStickers(sticker.pageId)) return { at, reach: null };
  const timeline = dayTimeline(page);
  if (inHead(timeline, sticker.y)) return { at, reach: null };
  const time = item ? timeOf(item) : null;
  if (time && !time.allDay) {
    const height = (moment: number) =>
      heightOfTime(timeline, minutesIntoLocalDay(moment, sticker.occurrence));
    const start = height(time.startsAt);
    return { at: { x: sticker.x, y: start }, reach: height(time.endsAt) - start };
  }
  return { at, reach: sticker.height > 0 ? sticker.height : null };
}

/** The stickers of a week's days' pages, each drawn in its day's column of the week's page, which
 *  is laid out as the day page's left column is. */
export function weekStickers(
  monday: string,
  stickers: Iterable<Sticker>,
  items: ReadonlyMap<string, Item>,
): BorrowedSticker[] {
  const columns = new Map(
    weekLayout(monday, weekPageSize).days.map(({ date, box }) => [dayPageId(date), box.x]),
  );
  return [...stickers].flatMap((sticker) => {
    const left = columns.get(sticker.pageId);
    if (left === undefined) return [];
    const { at, reach } = drawnOnPage(sticker, items.get(sticker.itemId));
    return [{ sticker: create(StickerSchema, { ...sticker, x: left + at.x, y: at.y }), reach }];
  });
}

/** The left columns of a week's days' pages, each in its day's column of the week's page, where
 *  the day's ink and text show, and where what's written wholly within the column, or typed in
 *  it, goes on the day's page. */
export function weekDayColumns(monday: string): PageInBox[] {
  return weekLayout(monday, weekPageSize).days.map(({ date, box }) => ({
    pageId: dayPageId(date),
    box,
  }));
}

/** The all-day events of a month's days, from the heads of their pages: the first two of each day,
 *  as its page's head orders them, each drawn in a slot of its day's square on the month's page. */
export function monthStickers(month: string, stickers: Iterable<Sticker>): BorrowedSticker[] {
  const squares = new Map(
    monthLayout(month, monthPageSize(month)).days.map(({ date, box }) => [dayPageId(date), box]),
  );
  const timeline = dayTimeline(a4Portrait);
  const heads = new Map<string, Sticker[]>();
  for (const sticker of stickers) {
    if (!squares.has(sticker.pageId) || !inHead(timeline, sticker.y)) continue;
    heads.set(sticker.pageId, [...(heads.get(sticker.pageId) ?? []), sticker]);
  }
  return [...heads].flatMap(([pageId, inHeadOf]) => {
    const square = squares.get(pageId);
    if (!square) return [];
    return inHeadOf
      .sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1))
      .slice(0, monthSquare.slots.length)
      .map((sticker, slot) => {
        const { x, y } = monthSquare.slots[slot] ?? monthSquare.slots[0];
        const placed = { ...sticker, x: square.x + x, y: square.y + y };
        return { sticker: create(StickerSchema, placed), reach: null };
      });
  });
}

/** How many all-day events a day's page's head holds. Hidden ones count, as they're on the page
 *  for everyone. */
export function allDayOn(date: string, stickers: Iterable<Sticker>): number {
  const pageId = dayPageId(date);
  const timeline = dayTimeline(a4Portrait);
  let inHeadOf = 0;
  for (const sticker of stickers) {
    if (sticker.pageId === pageId && inHead(timeline, sticker.y)) inHeadOf += 1;
  }
  return inHeadOf;
}

/** How many of a day's all-day events its page's head can't show: those past its slots, which pile
 *  on the last. Hidden ones count, as they're on the page for everyone. */
export function moreInHead(date: string, stickers: Iterable<Sticker>): number {
  return Math.max(allDayOn(date, stickers) - dayColumn.slots.length, 0);
}

/** How many tasks and events this device sees on a day, so hidden ones aren't counted: the tasks
 *  dated that day, with a time or not, and those with stickers on its page, such as a repeating
 *  task's on a day it was ticked; and the events with stickers on its page. A bill paid by hand
 *  due that day counts as a task. */
export function countOnDay(
  date: string,
  items: Iterable<Item>,
  stickers: Iterable<Sticker>,
): { tasks: number; events: number } {
  const seen = new Map<string, Item>();
  const tasks = new Set<string>();
  const events = new Set<string>();
  for (const item of items) {
    seen.set(item.id, item);
    if (tickable(item) && item.date === date) tasks.add(item.id);
  }
  const pageId = dayPageId(date);
  for (const sticker of stickers) {
    const kind = sticker.pageId === pageId ? seen.get(sticker.itemId)?.kind : undefined;
    if (kind === ItemKind.EVENT) events.add(sticker.itemId);
    else if (kind === ItemKind.TASK) tasks.add(sticker.itemId);
  }
  return { tasks: tasks.size, events: events.size };
}

/** What `countOnDay` counts on every day at once, by date, leaving out the days with nothing on
 *  them. */
export function countsByDay(
  items: Iterable<Item>,
  stickers: Iterable<Sticker>,
): Map<string, { tasks: number; events: number }> {
  const seen = new Map<string, Item>();
  const onDays = new Map<string, { tasks: Set<string>; events: Set<string> }>();
  const on = (date: string) => {
    const found = onDays.get(date) ?? { tasks: new Set<string>(), events: new Set<string>() };
    onDays.set(date, found);
    return found;
  };
  for (const item of items) {
    seen.set(item.id, item);
    if (tickable(item) && item.date !== "") on(item.date).tasks.add(item.id);
  }
  for (const sticker of stickers) {
    const page = calendarPageOf(sticker.pageId);
    const kind = page?.kind === "day" ? seen.get(sticker.itemId)?.kind : undefined;
    if (!page || kind === undefined) continue;
    if (kind === ItemKind.EVENT) on(page.date).events.add(sticker.itemId);
    else if (kind === ItemKind.TASK) on(page.date).tasks.add(sticker.itemId);
  }
  return new Map(
    [...onDays].map(([date, { tasks, events }]) => [
      date,
      { tasks: tasks.size, events: events.size },
    ]),
  );
}

/** A day's counts as people read them, such as ["2 tasks", "1 event"], leaving out what it has
 *  none of. */
export function describeCounts(counts: { tasks: number; events: number }): string[] {
  const of = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  return [
    ...(counts.tasks > 0 ? [of(counts.tasks, "task")] : []),
    ...(counts.events > 0 ? [of(counts.events, "event")] : []),
  ];
}

/** The titles of the events this device sees with stickers on a day's page, top to bottom, the
 *  all-day ones in its head first. */
export function eventsOnDay(
  date: string,
  items: ReadonlyMap<string, Item>,
  stickers: Iterable<Sticker>,
): string[] {
  const pageId = dayPageId(date);
  const placed = new Map<string, { title: string; y: number }>();
  for (const sticker of stickers) {
    const item = sticker.pageId === pageId ? items.get(sticker.itemId) : undefined;
    if (item?.kind !== ItemKind.EVENT) continue;
    const y = Math.min(sticker.y, placed.get(item.id)?.y ?? sticker.y);
    placed.set(item.id, { title: item.title, y });
  }
  return [...placed.values()]
    .sort((a, b) => a.y - b.y || a.title.localeCompare(b.title))
    .map(({ title }) => title);
}
