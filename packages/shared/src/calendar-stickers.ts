import {
  type Box,
  calendarLayout,
  calendarPageOf,
  calendarStickerGap,
  calendarStickerSize,
  heightOfTime,
  inStrip,
  type Timeline,
  timeAtHeight,
} from "./calendar-layout";
import { monthOf } from "./dates";
import { newId } from "./id";
import {
  dayPageId,
  firstDayOfWeek,
  isIsoDate,
  monthPageId,
  type PageSize,
  pageSizeFor,
  weekPageId,
} from "./page";
import { type PagePoint, type StickerKindName, stickerSizeOf } from "./sticker-spot";

/** The kinds of calendar page, each of which shows a dated item once. */
export type CalendarPageKind = "month" | "week" | "day";

/** Every kind of calendar page, from the one that shows the most days. */
export const calendarPageKinds: readonly CalendarPageKind[] = ["month", "week", "day"];

/** How much lower than the last sticker in a full day the next one goes, as in a pile. */
export const pileStep = 6;

/** The size of a sticker of `kind` on a page: the same for every kind on a calendar page, and the
 *  kind's own size anywhere else. */
export function stickerSizeOn(pageId: string, kind: StickerKindName | null): PageSize {
  return calendarPageOf(pageId) ? calendarStickerSize : stickerSizeOf(kind);
}

/** The id of the calendar page of a kind that shows a day. */
export function calendarPageId(kind: CalendarPageKind, date: string): string {
  switch (kind) {
    case "month":
      return monthPageId(monthOf(date));
    case "week":
      return weekPageId(firstDayOfWeek(date));
    case "day":
      return dayPageId(date);
  }
}

/** Whether a day is one a calendar page shows: in its month, in its week, or the day itself. */
export function showsDay(pageId: string, date: string): boolean {
  const calendar = calendarPageOf(pageId);
  return calendar !== null && isIsoDate(date) && calendarPageId(calendar.kind, date) === pageId;
}

/** The day whose space on a calendar page holds a point, or null when the point is in no day's,
 *  such as on a month page's days of other months, or on a page that isn't a calendar page. */
export function dayAt(pageId: string, page: PageSize, at: PagePoint): string | null {
  const day = calendarLayout(pageId, page)?.days.find(({ box }) => contains(box, at));
  return day?.date ?? null;
}

/** Where a calendar sticker put at `at` on a day goes so that it stays inside the day's space on
 *  the page: as close to `at` as that allows. Anywhere on the page for a day it doesn't show. */
export function keepInDay(pageId: string, page: PageSize, date: string, at: PagePoint): PagePoint {
  const box = calendarLayout(pageId, page)?.days.find((day) => day.date === date)?.box;
  const area = box ?? { x: 0, y: 0, ...page };
  const { width, height } = calendarStickerSize;
  const clamp = (value: number, from: number, size: number, length: number) =>
    Math.min(Math.max(value, from), Math.max(from + length - size, from));
  return {
    x: clamp(at.x, area.x, width, area.width),
    y: clamp(at.y, area.y, height, area.height),
  };
}

/** A sticker on a page, as placing calendar stickers needs it. `occurrence` is the day it's on, on
 *  a calendar page, and empty on any other page. */
export type PlacedSticker = {
  id: string;
  pageId: string;
  itemId: string;
  x: number;
  y: number;
  occurrence: string;
};

/** The next free spot in a day's box on a calendar page, or in a day page's strip: below the lowest
 *  of the day's stickers, at the left edge or just below or right of the `ink` in the way. Without
 *  one, as if there were no ink; and when the box is full, on the lowest sticker, like a pile. */
export function spotInDay(
  pageId: string,
  page: PageSize,
  date: string,
  stickers: Iterable<PlacedSticker>,
  ink: readonly Box[] = [],
): PagePoint {
  const layout = calendarLayout(pageId, page);
  const area = layout?.days.find((day) => day.date === date)?.stickers;
  const timeline = layout?.timeline ?? null;
  const box = area ?? { x: 0, y: 0, ...page };
  const { width, height } = calendarStickerSize;
  const left = box.x + calendarStickerGap;
  const right = Math.max(box.x + box.width - calendarStickerGap - width, left);
  const top = box.y + calendarStickerGap;
  const bottom = Math.max(box.y + box.height - calendarStickerGap - height, top);
  let lowest: PlacedSticker | null = null;
  for (const sticker of stickers) {
    if (sticker.pageId !== pageId || sticker.occurrence !== date) continue;
    if (timeline && !inStrip(timeline, sticker.y)) continue;
    if (!lowest || sticker.y > lowest.y) lowest = sticker;
  }
  const below = lowest ? lowest.y + height + calendarStickerGap : top;
  if (below > bottom && lowest) {
    const x = Math.min(Math.max(lowest.x, box.x), Math.max(box.x + box.width - width, box.x));
    return { x, y: Math.min(lowest.y + pileStep, bottom) };
  }
  const corners = { x: left, y: below, width: right - left, height: bottom - below };
  return clearSpot(corners, inkAround(ink, box)) ?? { x: left, y: below };
}

/** A day page's timeline, or null for any other page. */
export function timelineOf(pageId: string, page: PageSize): Timeline | null {
  return calendarLayout(pageId, page)?.timeline ?? null;
}

/** Where a sticker for a time goes on a day page's timeline, in minutes after midnight: its top
 *  edge at that time, in the first column right of the hours free of stickers and `ink`, or else of
 *  stickers; when every column is taken, in the first, a little right of those it covers. */
export function spotAtTime(
  pageId: string,
  page: PageSize,
  minutes: number,
  stickers: Iterable<PlacedSticker>,
  ink: readonly Box[] = [],
): PagePoint {
  const timeline = timelineOf(pageId, page);
  if (!timeline) return { x: 0, y: 0 };
  const { width, height } = calendarStickerSize;
  const y = heightOfTime(timeline, minutes);
  const right = timeline.box.x + timeline.box.width - width;
  const near = [...stickers].filter(
    (sticker) => sticker.pageId === pageId && Math.abs(sticker.y - y) < height,
  );
  const covers = (x: number) => near.filter((sticker) => Math.abs(sticker.x - x) < width).length;
  const inkNear = inkAround(ink, timeline.box);
  const columns: number[] = [];
  for (let x = timeline.left; x <= right; x += width + calendarStickerGap) {
    if (covers(x) === 0) columns.push(x);
  }
  const clear = columns.find((x) => !inkNear.some((box) => overlaps(box, { x, y, width, height })));
  const x = clear ?? columns[0];
  if (x !== undefined) return { x, y };
  return { x: Math.min(timeline.left + covers(timeline.left) * pileStep, right), y };
}

/** Where a sticker dropped on a day page with its top-left corner at `at` goes, and the time it
 *  then means, in minutes after midnight: on the timeline, at the nearest time it snaps to, right
 *  of the hours; or in the strip, with no time. Null for a page that isn't a day page. */
export function dropOnDayPage(
  pageId: string,
  page: PageSize,
  at: PagePoint,
): { at: PagePoint; time: number | null } | null {
  const layout = calendarLayout(pageId, page);
  const timeline = layout?.timeline;
  const strip = layout?.days[0]?.stickers;
  if (!timeline || !strip) return null;
  const { width, height } = calendarStickerSize;
  const { box } = timeline;
  const x = (from: number) => Math.min(Math.max(at.x, from), box.x + box.width - width);
  if (inStrip(timeline, at.y)) {
    const y = Math.min(Math.max(at.y, strip.y), strip.y + strip.height - height);
    return { at: { x: x(strip.x), y }, time: null };
  }
  const time = timeAtHeight(timeline, at.y);
  return { at: { x: x(timeline.left), y: heightOfTime(timeline, time) }, time };
}

/** What to change so that an item has one sticker on its day on each kind of calendar page: the
 *  calendar pages to create first, the stickers to place, those to move, and those to remove. */
export type CalendarStickerPlan = {
  pages: { pageId: string; kind: CalendarPageKind; size: PageSize }[];
  place: { stickerId: string; pageId: string; x: number; y: number; occurrence: string }[];
  move: { stickerId: string; x: number; y: number; occurrence: string }[];
  remove: string[];
};

/** Plans one sticker on an item's date on each kind of calendar page, at its time on a day page:
 *  one already there stays, or else one on the page moves there, or a new one is placed. Any others
 *  are removed, except on a `kept` day, such as a repeating task's ticked days. */
export function planCalendarStickers(options: {
  itemId: string;
  date: string | null;
  /** The item's time on its date, in minutes after its midnight, such as a task's time or when an
   *  event starts, or null for none. */
  time?: number | null;
  kept?: ReadonlySet<string>;
  /** Every sticker on the calendar pages the device or household knows, of every item. */
  stickers: readonly PlacedSticker[];
  /** The calendar pages that have been created, with their sizes. */
  pages: ReadonlyMap<string, PageSize>;
  /** The ink on a calendar page, as the boxes its strokes cover (`strokeBounds`), which new spots
   *  go around: asked only of the pages a spot is needed on. None for a page whose ink isn't held,
   *  which is placed on as if it had none. */
  inkOn?: (pageId: string) => readonly Box[];
}): CalendarStickerPlan {
  const { itemId, date, time = null, kept = new Set(), stickers, pages } = options;
  const inkOn = (pageId: string) => options.inkOn?.(pageId) ?? [];
  const plan: CalendarStickerPlan = { pages: [], place: [], move: [], remove: [] };
  for (const kind of calendarPageKinds) {
    const mine = stickers.filter(
      (sticker) => sticker.itemId === itemId && calendarPageOf(sticker.pageId)?.kind === kind,
    );
    const pageId = date === null ? null : calendarPageId(kind, date);
    const settled = mine.find(
      (sticker) => sticker.pageId === pageId && sticker.occurrence === date,
    );
    const loose = mine.filter((sticker) => sticker !== settled && !kept.has(sticker.occurrence));
    if (date === null || pageId === null || settled) {
      plan.remove.push(...loose.map(({ id }) => id));
    }
    if (date === null || pageId === null) continue;
    const size = pages.get(pageId) ?? pageSizeFor(kind);
    if (settled) {
      if (!sitsAtItsTime(settled, size, time)) {
        const others = stickers.filter((sticker) => sticker !== settled);
        const spot = spotFor(pageId, size, date, time, others, inkOn(pageId));
        plan.move.push({ stickerId: settled.id, ...spot, occurrence: date });
      }
      continue;
    }
    const spot = spotFor(pageId, size, date, time, stickers, inkOn(pageId));
    const onPage = loose.find((sticker) => sticker.pageId === pageId);
    if (onPage) {
      plan.move.push({ stickerId: onPage.id, ...spot, occurrence: date });
    } else {
      if (!pages.has(pageId)) plan.pages.push({ pageId, kind, size });
      plan.place.push({ stickerId: newId(), pageId, ...spot, occurrence: date });
    }
    plan.remove.push(...loose.filter((sticker) => sticker !== onPage).map(({ id }) => id));
  }
  return plan;
}

/** The stickers after a plan for an item, so that the next plan places around them. */
export function afterPlan(
  stickers: readonly PlacedSticker[],
  itemId: string,
  plan: CalendarStickerPlan,
): PlacedSticker[] {
  const removed = new Set(plan.remove);
  const moved = new Map(plan.move.map((move) => [move.stickerId, move]));
  return [
    ...stickers
      .filter(({ id }) => !removed.has(id))
      .map((sticker) => {
        const move = moved.get(sticker.id);
        return move ? { ...sticker, x: move.x, y: move.y, occurrence: move.occurrence } : sticker;
      }),
    ...plan.place.map(({ stickerId, ...placed }) => ({ id: stickerId, itemId, ...placed })),
  ];
}

function spotFor(
  pageId: string,
  page: PageSize,
  date: string,
  time: number | null,
  stickers: readonly PlacedSticker[],
  ink: readonly Box[],
): PagePoint {
  return time !== null && timelineOf(pageId, page)
    ? spotAtTime(pageId, page, time, stickers, ink)
    : spotInDay(pageId, page, date, stickers, ink);
}

function inkAround(ink: readonly Box[], area: Box): Box[] {
  const gap = calendarStickerGap;
  return ink
    .map((box) => ({
      x: box.x - gap,
      y: box.y - gap,
      width: box.width + 2 * gap,
      height: box.height + 2 * gap,
    }))
    .filter((box) => overlaps(box, area));
}

function clearSpot(corners: Box, taken: readonly Box[]): PagePoint | null {
  const { width, height } = calendarStickerSize;
  const within = (value: number, from: number, length: number) =>
    value >= from && value <= from + length;
  const ys = [corners.y, ...taken.map((box) => box.y + box.height)]
    .filter((y) => within(y, corners.y, corners.height))
    .sort((a, b) => a - b);
  for (const y of new Set(ys)) {
    const band = taken.filter((box) => box.y < y + height && box.y + box.height > y);
    const xs = [corners.x, ...band.map((box) => box.x + box.width)]
      .filter((x) => within(x, corners.x, corners.width))
      .sort((a, b) => a - b);
    const x = xs.find((x) => !band.some((box) => overlaps(box, { x, y, width, height })));
    if (x !== undefined) return { x, y };
  }
  return null;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function sitsAtItsTime(sticker: PlacedSticker, page: PageSize, time: number | null): boolean {
  const timeline = timelineOf(sticker.pageId, page);
  if (!timeline) return true;
  if (time === null) return inStrip(timeline, sticker.y);
  const y = heightOfTime(timeline, time);
  return Math.abs(sticker.y - y) < 0.5 && sticker.x >= timeline.left - 0.5;
}

function contains(box: Box, at: PagePoint): boolean {
  return at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height;
}
