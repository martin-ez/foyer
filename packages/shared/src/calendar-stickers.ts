import {
  type Box,
  calendarLayout,
  calendarPageOf,
  calendarStickerSize,
  dayColumn,
  dayTimeline,
  heightOfTime,
  inHead,
  type Timeline,
  timeAtHeight,
} from "./calendar-layout";
import { addDays, daysBetween, monthOf } from "./dates";
import { dayIn, type EventTime } from "./event";
import { newId } from "./id";
import {
  a4Portrait,
  dayPageId,
  firstDayOfWeek,
  isIsoDate,
  monthPageId,
  type PageSize,
  pageSizeFor,
  weekPageId,
} from "./page";
import { type PagePoint, type StickerKindName, stickerSizeOf } from "./sticker-spot";
import { minutesIntoDay } from "./time";

/** The kinds of calendar page. Only day pages hold stickers; weeks and months show their days. */
export type CalendarPageKind = "month" | "week" | "day";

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

/** Whether a page is a calendar page that shows a day: in its month, in its week, or the day
 *  itself. */
export function showsDay(pageId: string, date: string): boolean {
  const calendar = calendarPageOf(pageId);
  return calendar !== null && isIsoDate(date) && calendarPageId(calendar.kind, date) === pageId;
}

/** Whether stickers can go on a page as calendar stickers: whether it's a day's page. */
export function takesCalendarStickers(pageId: string): boolean {
  return calendarPageOf(pageId)?.kind === "day";
}

/** The day whose space on a calendar page holds a point, or null when the point is in no day's,
 *  such as between a week's columns or a month's squares, or on a page that isn't a calendar page.
 *  A day page belongs to its day, all of it. */
export function dayAt(pageId: string, page: PageSize, at: PagePoint): string | null {
  const day = calendarLayout(pageId, page)?.days.find(({ box }) => contains(box, at));
  return day?.date ?? null;
}

/** What a tap on a calendar page means: the day it's in and, on a day's page or a week's column of
 *  it, the time on its timeline, snapped, or null in its head or a month's square, for all day.
 *  Null where the tap is in no day, or on a page that isn't a calendar page. */
export function tapOnCalendar(
  pageId: string,
  page: PageSize,
  at: PagePoint,
): { date: string; time: number | null } | null {
  const calendar = calendarPageOf(pageId);
  const date = dayAt(pageId, page, at);
  if (!calendar || date === null) return null;
  if (calendar.kind === "month") return { date, time: null };
  const timeline = dayTimeline(calendar.kind === "day" ? page : a4Portrait);
  return { date, time: at.y < timeline.box.y ? null : timeAtHeight(timeline, at.y) };
}

/** What dropping a calendar sticker with its top edge at `y` on a day page means: the time on its
 *  timeline it snaps to, or null in its head, where an event happens all day and a task has no
 *  time, and so no sticker. Null for a page that isn't a day page. */
export function dropOnDayPage(
  pageId: string,
  page: PageSize,
  y: number,
): { time: number | null } | null {
  if (!takesCalendarStickers(pageId)) return null;
  const timeline = dayTimeline(page);
  return { time: inHead(timeline, y) ? null : timeAtHeight(timeline, y) };
}

/** What dropping a calendar sticker in `box` on a day's or a week's page means: the day it lands
 *  on, a day page's own or the week's column nearest its middle, and the time its top edge falls
 *  at on that day's timeline, or null in its head, as `dropOnDayPage` says. Null on a month's
 *  page, whose stickers stay where they are, and on a page that isn't a calendar page. */
export function dropOnCalendar(
  pageId: string,
  page: PageSize,
  box: Box,
): { date: string; time: number | null } | null {
  const calendar = calendarPageOf(pageId);
  if (calendar?.kind === "day") {
    const dropped = dropOnDayPage(pageId, page, box.y);
    return dropped && { date: calendar.date, ...dropped };
  }
  if (calendar?.kind !== "week") return null;
  const middle = box.x + box.width / 2;
  const away = ({ box: column }: { box: Box }) =>
    Math.max(column.x - middle, middle - (column.x + column.width), 0);
  const days = calendarLayout(pageId, page)?.days ?? [];
  const nearest = days.reduce<(typeof days)[number] | null>(
    (best, day) => (best === null || away(day) < away(best) ? day : best),
    null,
  );
  if (!nearest) return null;
  const timeline = dayTimeline(a4Portrait);
  return {
    date: nearest.date,
    time: inHead(timeline, box.y) ? null : timeAtHeight(timeline, box.y),
  };
}

/** A sticker on a calendar page, as placing calendar stickers needs it. `occurrence` is the day
 *  it's on, and `height` how far down an event's runs on a day page's timeline, or 0 for the
 *  kind's own height. */
export type PlacedSticker = {
  id: string;
  pageId: string;
  itemId: string;
  kind: StickerKindName | null;
  x: number;
  y: number;
  height: number;
  occurrence: string;
};

/** A task or an event, as working out the days it shows on needs it: a task's date and time, in
 *  minutes after midnight, or when an event happens. */
export type OnCalendar =
  | { kind: "task"; date: string | null; time: number | null }
  | { kind: "event"; time: EventTime };

/** One day an item shows on: in its day page's head, or on its timeline from a time to another,
 *  in minutes after the day's midnight. A task's sticker is at a time, so its `to` is its `from`. */
export type DayShowing = { date: string } & (
  | { place: "head" }
  | { place: "timeline"; from: number; to: number }
);

/** Which day a moment falls on, and how far into a day it is in minutes, in some time zone. */
export type DayClock = {
  dayOf: (at: number) => string;
  minutesInto: (at: number, date: string) => number;
};

/** A clock in a time zone, an IANA name such as "Europe/Madrid". */
export function zoneClock(timeZone: string): DayClock {
  return {
    dayOf: (at) => dayIn(at, timeZone),
    minutesInto: (at, date) => minutesIntoDay(at, date, timeZone),
  };
}

/** How many days an event over several days shows on at most, from its first. */
export const longestShown = 366;

/** The days an item shows on the calendar, by `clock`: a task with a time at its time on its day,
 *  and one without on none; an all-day event in the head of each of its days; and an event with
 *  times on its first day's timeline, from its start, and in the head of each later day it lasts. */
export function daysShowing(item: OnCalendar, clock: DayClock): DayShowing[] {
  if (item.kind === "task") {
    const { date, time } = item;
    return date === null || time === null
      ? []
      : [{ date, place: "timeline", from: time, to: time }];
  }
  const { time } = item;
  if (time.allDay) {
    const days = Math.min(daysBetween(time.startsOn, time.endsOn) + 1, longestShown);
    return Array.from({ length: Math.max(days, 1) }, (_, day) => ({
      date: addDays(time.startsOn, day),
      place: "head",
    }));
  }
  const first = clock.dayOf(time.startsAt);
  const last = clock.dayOf(Math.max(time.endsAt - 1, time.startsAt));
  const after = Math.min(Math.max(daysBetween(first, last), 0), longestShown - 1);
  const from = clock.minutesInto(time.startsAt, first);
  return [
    { date: first, place: "timeline", from, to: clock.minutesInto(time.endsAt, first) },
    ...Array.from({ length: after }, (_, day) => ({
      date: addDays(first, day + 1),
      place: "head" as const,
    })),
  ];
}

/** Something in a day page's left column, by `key`, its item's id: an all-day event in the head,
 *  ordered by whether it lasts several days, then by its first day; or a task or an event on the
 *  timeline, from the height of its start to that of its end, a task's being its start. */
export type OnDayPage =
  | { key: string; place: "head"; severalDays: boolean; firstDay: string }
  | { key: string; place: "timeline"; kind: "task" | "event"; top: number; bottom: number };

/** Where a calendar sticker sits on a day page: its top-left corner, and how far down an event's
 *  runs on the timeline, or 0 for the kind's own height. */
export type DaySpot = { x: number; y: number; height: number };

/** Lays out a day page's left column by key, to a hundredth of a point: the head's first all-day
 *  event in its first slot, the rest piled on the second; on the timeline, each at its time, an
 *  event a sticker tall at least, and each a step right of the earlier ones it overlaps. */
export function layOutDay(page: PageSize, entries: readonly OnDayPage[]): Map<string, DaySpot> {
  const spots = new Map<string, DaySpot>();
  for (const [key, spot] of layOut(page, entries)) {
    spots.set(key, {
      x: hundredths(spot.x),
      y: hundredths(spot.y),
      height: hundredths(spot.height),
    });
  }
  return spots;
}

function layOut(page: PageSize, entries: readonly OnDayPage[]): Map<string, DaySpot> {
  const { left, step, slots, width } = dayColumn;
  const { height: tall, width: wide } = calendarStickerSize;
  const spots = new Map<string, DaySpot>();
  const head = entries
    .filter((entry) => entry.place === "head")
    .sort(
      (a, b) =>
        Number(b.severalDays) - Number(a.severalDays) ||
        compare(a.firstDay, b.firstDay) ||
        compare(a.key, b.key),
    );
  head.forEach(({ key }, index) => {
    spots.set(key, { x: left, y: slots[Math.min(index, slots.length - 1)] ?? 0, height: 0 });
  });
  const fit = (top: number, height: number) => Math.max(Math.min(top, page.height - height), 0);
  const timed = entries
    .filter((entry) => entry.place === "timeline")
    .map((entry) => ({ ...entry, height: Math.max(entry.bottom - entry.top, tall) }))
    .sort((a, b) => a.top - b.top || compare(a.key, b.key));
  const furthest = Math.max(Math.floor((width - left - wide) / step), 0);
  const steps: number[] = [];
  timed.forEach((entry, index) => {
    const under = timed
      .slice(0, index)
      .map((earlier, at) => ({ earlier, steps: steps[at] ?? 0 }))
      .filter(({ earlier }) => earlier.top + earlier.height > entry.top);
    const taken =
      under.length === 0 ? 0 : Math.min(Math.max(...under.map((each) => each.steps)) + 1, furthest);
    steps.push(taken);
    const { height } = entry;
    spots.set(entry.key, {
      x: left + taken * step,
      y: fit(entry.top, height),
      height: entry.kind === "event" ? height : 0,
    });
  });
  return spots;
}

/** What a day page holds of an item that shows on it, from the day it shows there and how many
 *  days it shows on, at heights on `timeline`. */
export function onDayPageOf(
  key: string,
  kind: "task" | "event",
  showing: DayShowing,
  days: readonly DayShowing[],
  timeline: Timeline,
): OnDayPage {
  if (showing.place === "head") {
    const firstDay = days[0]?.date ?? showing.date;
    return { key, place: "head", severalDays: days.length > 1, firstDay };
  }
  const top = heightOfTime(timeline, showing.from);
  const bottom = kind === "task" ? top : heightOfTime(timeline, showing.to);
  return { key, place: "timeline", kind, top, bottom };
}

/** What a day page holds of an item from where its sticker sits, for one that isn't known or isn't
 *  on that day any more: in the head, lasting several days when the item has stickers on several
 *  day pages, or on the timeline from the sticker's top down its height. */
export function onDayPageFrom(
  sticker: PlacedSticker,
  stickers: readonly PlacedSticker[],
  timeline: Timeline,
): OnDayPage {
  const key = sticker.itemId;
  if (inHead(timeline, sticker.y)) {
    const days = [
      ...new Set(
        stickers
          .filter((each) => each.itemId === sticker.itemId && takesCalendarStickers(each.pageId))
          .map(({ occurrence }) => occurrence),
      ),
    ].sort(compare);
    return {
      key,
      place: "head",
      severalDays: days.length > 1,
      firstDay: days[0] ?? sticker.occurrence,
    };
  }
  const kind = sticker.kind === "event" ? "event" : "task";
  return { key, place: "timeline", kind, top: sticker.y, bottom: sticker.y + sticker.height };
}

/** What to change so that an item has a sticker on each day page it shows on: the day pages to
 *  create first, the stickers to place, those to move, and those to remove. */
export type CalendarStickerPlan = {
  pages: { pageId: string; kind: "day"; size: PageSize }[];
  place: {
    stickerId: string;
    pageId: string;
    x: number;
    y: number;
    height: number;
    occurrence: string;
  }[];
  move: { stickerId: string; x: number; y: number; height: number; occurrence: string }[];
  remove: string[];
};

/** Plans a sticker on the page of each day an item shows on, where `layOutDay` puts it: the one
 *  already on that day, moved there if needed, or a new one. Its others are removed, except on day
 *  pages of `kept` days, such as a repeating task's ticked days. */
export function planCalendarStickers(options: {
  itemId: string;
  kind: "task" | "event";
  /** The days it shows on, as `daysShowing` gives them. */
  days: readonly DayShowing[];
  kept?: ReadonlySet<string>;
  /** Every sticker on the calendar pages the device or household knows, of every item. */
  stickers: readonly PlacedSticker[];
  /** The calendar pages that have been created, with their sizes. */
  pages: ReadonlyMap<string, PageSize>;
  /** The days each other item shows on, or null for one that isn't known, as `layOutDayPage`
   *  takes them. */
  daysOf?: DaysOf;
}): CalendarStickerPlan {
  const { itemId, kind, days, kept = new Set(), stickers, pages, daysOf = () => null } = options;
  const plan: CalendarStickerPlan = { pages: [], place: [], move: [], remove: [] };
  const mine = stickers.filter(
    (sticker) => sticker.itemId === itemId && calendarPageOf(sticker.pageId) !== null,
  );
  const staying = new Set<string>();
  const onDays = new Set(days.map(({ date }) => date));
  for (const showing of days) {
    const pageId = dayPageId(showing.date);
    const size = pages.get(pageId) ?? pageSizeFor("day");
    const timeline = dayTimeline(size);
    const others = stickers.filter(
      (sticker) => sticker.pageId === pageId && sticker.itemId !== itemId,
    );
    const entries = [
      onDayPageOf(itemId, kind, showing, days, timeline),
      ...others.map((sticker) => entryOf(sticker, stickers, timeline, daysOf)),
    ];
    const spot = layOutDay(size, entries).get(itemId) ?? { x: 0, y: 0, height: 0 };
    const onPage = mine.filter((sticker) => sticker.pageId === pageId && !staying.has(sticker.id));
    const settled =
      onPage.find((sticker) => sticker.occurrence === showing.date) ??
      onPage.find((sticker) => !kept.has(sticker.occurrence) && !onDays.has(sticker.occurrence));
    if (settled) {
      staying.add(settled.id);
      if (settled.occurrence !== showing.date || !sitsAt(settled, spot)) {
        plan.move.push({ stickerId: settled.id, ...spot, occurrence: showing.date });
      }
      continue;
    }
    if (!pages.has(pageId)) plan.pages.push({ pageId, kind: "day", size });
    plan.place.push({ stickerId: newId(), pageId, ...spot, occurrence: showing.date });
  }
  for (const sticker of mine) {
    if (staying.has(sticker.id)) continue;
    const keep = takesCalendarStickers(sticker.pageId) && kept.has(sticker.occurrence);
    if (!keep) plan.remove.push(sticker.id);
  }
  return plan;
}

/** The days an item shows on, as `daysShowing` gives them, or null for one that isn't known. */
export type DaysOf = (itemId: string) => readonly DayShowing[] | null;

/** The stickers on a day page that aren't where `layOutDay` puts them, each with its spot: laid
 *  out from their items' days, by `daysOf`, when their items show on the page's day, and from
 *  where they sit otherwise, such as a repeating task's on a day it was ticked. */
export function layOutDayPage(
  pageId: string,
  page: PageSize,
  stickers: readonly PlacedSticker[],
  daysOf: DaysOf,
): { sticker: PlacedSticker; spot: DaySpot }[] {
  const timeline = dayTimeline(page);
  const onPage = stickers.filter((sticker) => sticker.pageId === pageId);
  const entries = new Map(
    onPage.map((sticker) => [sticker.itemId, entryOf(sticker, stickers, timeline, daysOf)]),
  );
  const spots = layOutDay(page, [...entries.values()]);
  return onPage.flatMap((sticker) => {
    const spot = spots.get(sticker.itemId);
    return spot && !sitsAt(sticker, spot) ? [{ sticker, spot }] : [];
  });
}

function entryOf(
  sticker: PlacedSticker,
  stickers: readonly PlacedSticker[],
  timeline: Timeline,
  daysOf: DaysOf,
): OnDayPage {
  const days = daysOf(sticker.itemId) ?? [];
  const showing = days.find(({ date }) => date === sticker.occurrence);
  if (!showing) return onDayPageFrom(sticker, stickers, timeline);
  const kind = sticker.kind === "event" ? "event" : "task";
  return onDayPageOf(sticker.itemId, kind, showing, days, timeline);
}

/** The stickers after a plan for an item, so that the next plan places around them. */
export function afterPlan(
  stickers: readonly PlacedSticker[],
  item: { id: string; kind: StickerKindName },
  plan: CalendarStickerPlan,
): PlacedSticker[] {
  const removed = new Set(plan.remove);
  const moved = new Map(plan.move.map((move) => [move.stickerId, move]));
  return [
    ...stickers
      .filter(({ id }) => !removed.has(id))
      .map((sticker) => {
        const move = moved.get(sticker.id);
        if (!move) return sticker;
        const { x, y, height, occurrence } = move;
        return { ...sticker, x, y, height, occurrence };
      }),
    ...plan.place.map(({ stickerId, ...placed }) => ({
      id: stickerId,
      itemId: item.id,
      kind: item.kind,
      ...placed,
    })),
  ];
}

/** Whether a sticker sits at a spot, to within a hundredth of a point, as positions are stored. */
export function sitsAt(sticker: { x: number; y: number; height: number }, spot: DaySpot): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
  return near(sticker.x, spot.x) && near(sticker.y, spot.y) && near(sticker.height, spot.height);
}

function hundredths(value: number): number {
  return Math.round(value * 100) / 100;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function contains(box: Box, at: PagePoint): boolean {
  return at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height;
}
