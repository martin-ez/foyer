import { addDays, daysIn } from "./dates";
import {
  a4Portrait,
  firstDayOfWeek,
  isIsoDate,
  isIsoMonth,
  monthSquares,
  type PageSize,
  weekColumns,
  weeksIn,
} from "./page";
import type { PagePoint } from "./sticker-spot";
import { timeOfDay } from "./time";

/** The size of a sticker on a calendar page, of any kind, in points: one line tall. An event's on
 *  a day page's timeline runs down to its end, and is never shorter. */
export const calendarStickerSize: PageSize = { width: 200, height: 32 };

/** A rectangle on a page, in points from its top-left corner. */
export type Box = { x: number; y: number; width: number; height: number };

/** A line printed on a page, from one point to another, in the page's own points. */
export type RuledLine = { from: { x: number; y: number }; to: { x: number; y: number } };

/** A sheet of paper a page is made of, in the page's own points, shaded for a day of another
 *  month. */
export type Sheet = Box & { shaded?: boolean };

/** What's printed on a page's paper, such as a calendar's grid, in the page's own points. */
export type Ruling = {
  /** The sheets the page is made of, each lying on the desk on its own, such as a week's days'
   *  columns and a month's days, with the desk showing between them. Without them, the whole page
   *  is one sheet. */
  sheets?: readonly Sheet[];
  /** Rules that divide the page, such as under a day's head. */
  lines: readonly RuledLine[];
  /** Fainter rules to write along, such as a day's hours. */
  guides: readonly RuledLine[];
  /** The lines or grid printed across a notebook page to write along. */
  notebookGuides?: readonly RuledLine[];
  /** Margin lines printed in red, as on ruled paper. */
  margins: readonly RuledLine[];
  /** Dots to write along, such as a dotted notebook page's. */
  dots?: readonly { x: number; y: number }[];
};

/** How a day page's left column is laid out, in its points: everything Foyer places on the day
 *  stays in it, and the rest of the page is room to write. A week's page shows these columns. */
export const dayColumn = {
  /** Its width, which a faint red line marks. */
  width: weekColumns.width,
  /** How far right of the page's edge stickers start. */
  left: 20,
  /** How much further right an event goes for each step it takes over events it overlaps. */
  step: 16,
  /** The bottom of its head, which holds the date and the day's all-day events. */
  head: 128,
  /** The tops of the two slots in its head for all-day events. */
  slots: [58, 92],
  /** Where the date and the weekday are printed, across the top of its head. */
  date: { x: 12, y: 10, width: 242, height: 44 },
  /** How far from the page's edges its rules stop. */
  inset: 12,
  /** The height of 07:00 on its timeline, and of each hour after it. */
  timelineTop: 144,
  hour: 45.2,
} as const;

/** How a month's square is laid out, in its points: its date, two slots for all-day events, and
 *  how many tasks and events the day has at its foot. */
export const monthSquare = {
  date: { x: 12, y: 8, width: 120, height: 32 },
  slots: [
    { x: 20, y: 40 },
    { x: 20, y: 76 },
  ],
  counts: { x: 12, y: 116, width: 216, height: 24 },
} as const;

/** A day on a calendar page, in its points: where its date is printed, if anywhere, and the space
 *  that belongs to it. A month's page also shows the days of the months before and after it that
 *  share its weeks, muted. */
export type DayOnPage = { date: string; label: Box | null; box: Box; otherMonth?: boolean };

/** A day page's head, at its top: the date, and two slots for the day's all-day events. */
export type DayHead = { box: Box; slots: readonly PagePoint[] };

/** What a calendar page prints, in its own points, and where each of its days is. */
export type CalendarLayout = {
  days: DayOnPage[];
  /** A day page's head. Null on a month or week page. */
  head: DayHead | null;
  /** Where height means time on a day page, below its head. Null on a month or week page. */
  timeline: Timeline | null;
  /** A week page's band below its days, to write in. Null on a month or day page. */
  band: Box | null;
  ruling: Ruling;
};

/** A day page's timeline, where a sticker's top edge is at its item's time, in the page's points.
 *  Times it doesn't show sit at its top or bottom. */
export type Timeline = {
  /** The part of the page it takes, below the head. */
  box: Box;
  /** Where stickers on it start across the page. */
  left: number;
  /** The earliest and latest times it shows, in minutes after midnight. */
  from: number;
  to: number;
  /** The heights of those times. */
  top: number;
  bottom: number;
  /** Each whole hour it shows, such as "07:00", at its height. */
  hours: { time: string; y: number }[];
};

/** How many minutes apart the times are that a sticker snaps to on a day page's timeline. */
export const timelineStep = 15;

/** The height of a time on a timeline, in minutes after midnight, or of the nearest time it
 *  shows. */
export function heightOfTime(timeline: Timeline, minutes: number): number {
  const { from, to, top, bottom } = timeline;
  const shown = Math.min(Math.max(minutes, from), to);
  return top + ((shown - from) * (bottom - top)) / (to - from);
}

/** The time at a height on a timeline, in minutes after midnight, snapped to the nearest
 *  `timelineStep` minutes that it shows. */
export function timeAtHeight(timeline: Timeline, y: number): number {
  const { from, to, top, bottom } = timeline;
  const minutes = from + ((y - top) * (to - from)) / (bottom - top);
  const snapped = Math.round(minutes / timelineStep) * timelineStep;
  return Math.min(Math.max(snapped, from), to);
}

/** Whether a calendar sticker whose top edge is at `y` sits in a day page's head, rather than on
 *  its timeline: whether its middle is above the timeline. */
export function inHead(timeline: Timeline, y: number): boolean {
  return y + calendarStickerSize.height / 2 < timeline.box.y;
}

/** What kind of calendar page an id names, and its date: a month as "2026-11", a week by its
 *  Monday, or a day. Null for any other page. */
export function calendarPageOf(
  pageId: string,
): { kind: "month" | "week" | "day"; date: string } | null {
  const [kind = "", date = ""] = pageId.split(":");
  const named = kind === "month" ? isIsoMonth(date) : isIsoDate(date);
  if (pageId !== `${kind}:${date}` || !named) return null;
  if (kind === "week" && firstDayOfWeek(date) !== date) return null;
  return kind === "month" || kind === "week" || kind === "day" ? { kind, date } : null;
}

/** The layout of a calendar page from its id, at its size, or null for a page that isn't a
 *  calendar page. */
export function calendarLayout(pageId: string, page: PageSize): CalendarLayout | null {
  const calendar = calendarPageOf(pageId);
  if (!calendar) return null;
  switch (calendar.kind) {
    case "month":
      return monthLayout(calendar.date, page);
    case "week":
      return weekLayout(calendar.date, page);
    case "day":
      return dayLayout(calendar.date, page);
  }
}

/** A day page's timeline, at its size: from 07:00 to 22:00 below its head. */
export function dayTimeline(page: PageSize): Timeline {
  const { width, head, left, timelineTop, hour } = dayColumn;
  const timeline: Timeline = {
    box: { x: 0, y: head, width, height: page.height - head },
    left,
    from: timelineFrom,
    to: timelineTo,
    top: timelineTop,
    bottom: timelineTop + ((timelineTo - timelineFrom) / 60) * hour,
    hours: [],
  };
  for (let minutes = timelineFrom; minutes <= timelineTo; minutes += 60) {
    timeline.hours.push({ time: timeOfDay(minutes), y: heightOfTime(timeline, minutes) });
  }
  return timeline;
}

/** A day's page: the whole page belongs to the day. Its left column, which a margin line marks,
 *  holds what Foyer places: the date and up to two all-day events in its head, and below it a
 *  timeline from 07:00 to 22:00, with a faint rule across the page for each hour. */
export function dayLayout(date: string, page: PageSize): CalendarLayout {
  const timeline = dayTimeline(page);
  const { width, head, slots, left, inset } = dayColumn;
  const across = (y: number) => ({ from: { x: inset, y }, to: { x: page.width - inset, y } });
  return {
    days: [{ date, label: dayColumn.date, box: { x: 0, y: 0, ...page } }],
    head: {
      box: { x: 0, y: 0, width, height: head },
      slots: slots.map((y) => ({ x: left, y })),
    },
    timeline,
    band: null,
    ruling: {
      lines: [across(head)],
      guides: timeline.hours.map(({ y }) => across(y)),
      margins: [{ from: { x: width, y: 0 }, to: { x: width, y: page.height } }],
    },
  };
}

const timelineFrom = 7 * 60;
const timelineTo = 22 * 60;

/** A week's page, named by its Monday: the left column of each of its days' pages, side by side
 *  and ruled as they are, each a sheet of its own with the desk between them, and a band below
 *  them to write in, ruled on the desk. */
export function weekLayout(monday: string, page: PageSize): CalendarLayout {
  const { width, gap } = weekColumns;
  const height = a4Portrait.height;
  const timeline = dayTimeline(a4Portrait);
  const band = { x: 0, y: height, width: page.width, height: page.height - height };
  const days = Array.from({ length: 7 }, (_, index) => {
    const x = index * (width + gap);
    return {
      date: addDays(monday, index),
      label: { ...dayColumn.date, x: x + dayColumn.date.x },
      box: { x, y: 0, width, height },
    };
  });
  const along = (x: number) => (y: number) => ({
    from: { x: x + dayColumn.inset, y },
    to: { x: x + width, y },
  });
  const bandRules = Array.from(
    { length: Math.floor((band.height - bandRuling.firstBelowTop) / bandRuling.apart) + 1 },
    (_, row) => {
      const y = band.y + bandRuling.firstBelowTop + row * bandRuling.apart;
      return { from: { x: 0, y }, to: { x: page.width, y } };
    },
  );
  return {
    days,
    head: null,
    timeline: null,
    band,
    ruling: {
      sheets: days.map(({ box }) => box),
      lines: [...days.map(({ box }) => along(box.x)(dayColumn.head)), ...bandRules],
      guides: days.flatMap(({ box }) => timeline.hours.map(({ y }) => along(box.x)(y))),
      margins: [],
    },
  };
}

const bandRuling = { firstBelowTop: 40, apart: 48 };

/** A month's page, from the month as "2026-11": a square for each day, in a column for each
 *  weekday and a row for each week the month touches, each a sheet of its own with the desk
 *  between them. The days of the months before and after it that share its weeks are shaded. */
export function monthLayout(month: string, _page: PageSize): CalendarLayout {
  const first = `${month}-01`;
  const offset = weekdayIndex(first);
  const count = daysIn(month);
  const rows = weeksIn(month);
  const { width, height, gap } = monthSquares;
  const days = Array.from({ length: rows * 7 }, (_, index) => {
    const box = {
      x: (index % 7) * (width + gap),
      y: Math.floor(index / 7) * (height + gap),
      width,
      height,
    };
    const label = {
      ...monthSquare.date,
      x: box.x + monthSquare.date.x,
      y: box.y + monthSquare.date.y,
    };
    const otherMonth = index < offset || index >= offset + count;
    return {
      date: addDays(first, index - offset),
      label,
      box,
      ...(otherMonth ? { otherMonth } : {}),
    };
  });
  return {
    days,
    head: null,
    timeline: null,
    band: null,
    ruling: {
      sheets: days.map(({ box, otherMonth }) => (otherMonth ? { ...box, shaded: true } : box)),
      lines: [],
      guides: [],
      margins: [],
    },
  };
}

function weekdayIndex(date: string): number {
  const monday = firstDayOfWeek(date);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index)).indexOf(date);
}
