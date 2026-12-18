import {
  a4Portrait,
  afterPlan,
  calendarPageId,
  calendarStickerSize,
  type DayShowing,
  dayAt,
  daysShowing,
  dayTimeline,
  dropOnCalendar,
  dropOnDayPage,
  heightOfTime,
  itemStickerSize,
  layOutDay,
  layOutDayPage,
  longestShown,
  monthPageSize,
  type OnDayPage,
  onDayPageFrom,
  onDayPageOf,
  type PlacedSticker,
  planCalendarStickers,
  showsDay,
  sitsAt,
  stickerSizeOn,
  takesCalendarStickers,
  tapOnCalendar,
  weekPageSize,
  zoneClock,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";

const month = "month:2026-12";
const week = "week:2026-11-30";
const day = "day:2026-12-02";
const timeline = dayTimeline(a4Portrait);
const at = (minutes: number) => Math.round(heightOfTime(timeline, minutes) * 100) / 100;
const utc = zoneClock("UTC");
const moment = (iso: string) => Date.parse(iso);

let made = 0;
function sticker(more: Partial<PlacedSticker> = {}): PlacedSticker {
  made += 1;
  return {
    id: `sticker-${made}`,
    pageId: day,
    itemId: `item-${made}`,
    kind: "event",
    x: 20,
    y: at(9 * 60),
    height: 0,
    occurrence: "2026-12-02",
    ...more,
  };
}

describe("stickerSizeOn", () => {
  it("gives every sticker on a calendar page the calendar's size", () => {
    for (const pageId of [month, week, day]) {
      expect(stickerSizeOn(pageId, "task")).toEqual(calendarStickerSize);
      expect(stickerSizeOn(pageId, "event")).toEqual(calendarStickerSize);
    }
  });

  it("gives stickers on other pages their kind's size", () => {
    expect(stickerSizeOn("space:0190c6c4-6c2b-7d4e-8a1b-1234567890ab:1", "task")).toEqual(
      itemStickerSize,
    );
  });
});

describe("calendarPageId, showsDay and takesCalendarStickers", () => {
  it("names the month, week and day pages that show a day", () => {
    expect(calendarPageId("month", "2026-12-02")).toBe(month);
    expect(calendarPageId("week", "2026-12-02")).toBe(week);
    expect(calendarPageId("day", "2026-12-02")).toBe(day);
  });

  it("says which days a calendar page shows", () => {
    expect(showsDay(month, "2026-12-31")).toBe(true);
    expect(showsDay(month, "2026-11-30")).toBe(false);
    expect(showsDay(week, "2026-12-06")).toBe(true);
    expect(showsDay(week, "2026-12-07")).toBe(false);
    expect(showsDay(day, "2026-12-02")).toBe(true);
    expect(showsDay(day, "2026-12-03")).toBe(false);
    expect(showsDay("item:0190c6c4-6c2b-7d4e-8a1b-1234567890ab", "2026-12-02")).toBe(false);
  });

  it("takes calendar stickers only on day pages", () => {
    expect(takesCalendarStickers(day)).toBe(true);
    expect(takesCalendarStickers(week)).toBe(false);
    expect(takesCalendarStickers(month)).toBe(false);
    expect(takesCalendarStickers("space:0190c6c4-6c2b-7d4e-8a1b-1234567890ab:1")).toBe(false);
  });
});

describe("dayAt", () => {
  it("finds the day of a month's square, other months' days too, and none between squares", () => {
    const size = monthPageSize("2026-12");

    expect(dayAt(month, size, { x: 2 * 248 + 100, y: 70 })).toBe("2026-12-02");
    expect(dayAt(month, size, { x: 10, y: 10 })).toBe("2026-11-30");
    expect(dayAt(month, size, { x: 244, y: 200 })).toBeNull();
  });

  it("finds the day of a week's column, and none between columns or in the band", () => {
    expect(dayAt(week, weekPageSize, { x: 2 * 280 + 100, y: 400 })).toBe("2026-12-02");
    expect(dayAt(week, weekPageSize, { x: 275, y: 400 })).toBeNull();
    expect(dayAt(week, weekPageSize, { x: 100, y: 950 })).toBeNull();
  });

  it("gives the whole of a day page to its day, and finds none off calendar pages", () => {
    expect(dayAt(day, a4Portrait, { x: 500, y: 800 })).toBe("2026-12-02");
    expect(dayAt("space:0190c6c4-6c2b-7d4e-8a1b-1234567890ab:1", a4Portrait, { x: 1, y: 1 })).toBe(
      null,
    );
  });
});

describe("tapOnCalendar and dropOnDayPage", () => {
  it("turns a tap on a day page's timeline into its time, and in its head into all day", () => {
    expect(tapOnCalendar(day, a4Portrait, { x: 400, y: at(10 * 60) + 3 })).toEqual({
      date: "2026-12-02",
      time: 10 * 60,
    });
    expect(tapOnCalendar(day, a4Portrait, { x: 400, y: 100 })).toEqual({
      date: "2026-12-02",
      time: null,
    });
  });

  it("reads a week's column as its day's page, and a month's square as its day", () => {
    const column = 2 * 280;

    expect(tapOnCalendar(week, weekPageSize, { x: column + 50, y: at(10 * 60) })).toEqual({
      date: "2026-12-02",
      time: 10 * 60,
    });
    expect(tapOnCalendar(week, weekPageSize, { x: column + 50, y: 60 })).toEqual({
      date: "2026-12-02",
      time: null,
    });
    expect(tapOnCalendar(month, monthPageSize("2026-12"), { x: 2 * 248 + 100, y: 70 })).toEqual({
      date: "2026-12-02",
      time: null,
    });
  });

  it("means nothing outside every day, or on a page that isn't a calendar page", () => {
    expect(tapOnCalendar(week, weekPageSize, { x: 100, y: 950 })).toBeNull();
    expect(tapOnCalendar(month, monthPageSize("2026-12"), { x: 244, y: 200 })).toBeNull();
    expect(
      tapOnCalendar("space:0190c6c4-6c2b-7d4e-8a1b-1234567890ab:1", a4Portrait, { x: 1, y: 1 }),
    ).toBeNull();
  });

  it("snaps a sticker dropped on the timeline to the nearest quarter of an hour", () => {
    expect(dropOnDayPage(day, a4Portrait, at(16 * 60 + 20))).toEqual({ time: 16 * 60 + 15 });
    expect(dropOnDayPage(day, a4Portrait, at(16 * 60 + 25))).toEqual({ time: 16 * 60 + 30 });
  });

  it("means no time for a sticker dropped with its middle in the head", () => {
    expect(dropOnDayPage(day, a4Portrait, 92)).toEqual({ time: null });
    expect(dropOnDayPage(day, a4Portrait, 130)).toEqual({ time: 7 * 60 });
    expect(dropOnDayPage(month, monthPageSize("2026-12"), 92)).toBeNull();
  });
});

describe("dropOnCalendar", () => {
  const size = { width: calendarStickerSize.width, height: calendarStickerSize.height };

  it("keeps a sticker dropped on a day page on its day, at the time its top edge falls at", () => {
    expect(dropOnCalendar(day, a4Portrait, { x: 400, y: at(10 * 60), ...size })).toEqual({
      date: "2026-12-02",
      time: 10 * 60,
    });
  });

  it("puts a sticker dropped on a week on the day whose column holds its middle", () => {
    const thursday = 3 * 280;

    expect(
      dropOnCalendar(week, weekPageSize, { x: thursday + 20, y: at(10 * 60), ...size }),
    ).toEqual({ date: "2026-12-03", time: 10 * 60 });
    expect(dropOnCalendar(week, weekPageSize, { x: thursday + 20, y: 60, ...size })).toEqual({
      date: "2026-12-03",
      time: null,
    });
  });

  it("puts a sticker whose middle is between a week's columns on the nearest", () => {
    const friday = 4 * 280;
    const justBefore = friday - 3 - size.width / 2;

    expect(dropOnCalendar(week, weekPageSize, { x: justBefore, y: at(9 * 60), ...size })).toEqual({
      date: "2026-12-04",
      time: 9 * 60,
    });
  });

  it("leaves a month's stickers where they are", () => {
    expect(
      dropOnCalendar(month, monthPageSize("2026-12"), { x: 2 * 248, y: 70, ...size }),
    ).toBeNull();
  });

  it("means nothing on a page that isn't a calendar page", () => {
    expect(
      dropOnCalendar("018f2a3b-0000-7000-8000-000000000001", a4Portrait, {
        x: 20,
        y: 300,
        ...size,
      }),
    ).toBeNull();
  });
});

describe("daysShowing", () => {
  it("shows a task with a time on its day, at its time, and one without a time nowhere", () => {
    expect(daysShowing({ kind: "task", date: "2026-12-02", time: 19 * 60 }, utc)).toEqual([
      { date: "2026-12-02", place: "timeline", from: 19 * 60, to: 19 * 60 },
    ]);
    expect(daysShowing({ kind: "task", date: "2026-12-02", time: null }, utc)).toEqual([]);
    expect(daysShowing({ kind: "task", date: null, time: null }, utc)).toEqual([]);
  });

  it("shows an all-day event in the head of each of its days", () => {
    const time = { allDay: true, startsOn: "2026-12-04", endsOn: "2026-12-06" } as const;

    expect(daysShowing({ kind: "event", time }, utc)).toEqual([
      { date: "2026-12-04", place: "head" },
      { date: "2026-12-05", place: "head" },
      { date: "2026-12-06", place: "head" },
    ]);
  });

  it("shows an event with times on its first day's timeline, then in the head of later days", () => {
    const time = {
      allDay: false,
      startsAt: moment("2026-12-04T18:00:00Z"),
      endsAt: moment("2026-12-06T10:00:00Z"),
    } as const;

    expect(daysShowing({ kind: "event", time }, utc)).toEqual([
      { date: "2026-12-04", place: "timeline", from: 18 * 60, to: 2 * 1440 + 10 * 60 },
      { date: "2026-12-05", place: "head" },
      { date: "2026-12-06", place: "head" },
    ]);
  });

  it("leaves out the next day for an event that ends at midnight", () => {
    const time = {
      allDay: false,
      startsAt: moment("2026-12-04T22:00:00Z"),
      endsAt: moment("2026-12-05T00:00:00Z"),
    } as const;

    expect(daysShowing({ kind: "event", time }, utc).map(({ date }) => date)).toEqual([
      "2026-12-04",
    ]);
  });

  it("works out an event's days in the clock's time zone", () => {
    const time = {
      allDay: false,
      startsAt: moment("2026-12-04T23:30:00Z"),
      endsAt: moment("2026-12-05T00:30:00Z"),
    } as const;

    expect(daysShowing({ kind: "event", time }, zoneClock("Europe/Madrid"))).toEqual([
      { date: "2026-12-05", place: "timeline", from: 30, to: 90 },
    ]);
  });

  it("shows an event over more than a year on its first year's days only", () => {
    const time = { allDay: true, startsOn: "2026-01-01", endsOn: "2030-01-01" } as const;
    const days = daysShowing({ kind: "event", time }, utc);

    expect(days).toHaveLength(longestShown);
    expect(days.at(-1)?.date).toBe("2027-01-01");
  });
});

describe("layOutDay", () => {
  const event = (key: string, from: number, to: number): OnDayPage => ({
    key,
    place: "timeline",
    kind: "event",
    top: at(from),
    bottom: at(to),
  });
  const task = (key: string, time: number): OnDayPage => ({
    key,
    place: "timeline",
    kind: "task",
    top: at(time),
    bottom: at(time),
  });

  it("runs an event down to its end, and keeps a short one a sticker tall", () => {
    const spots = layOutDay(a4Portrait, [
      event("grandma", 10 * 60, 16 * 60),
      event("call", 12 * 60, 12 * 60 + 10),
    ]);

    expect(spots.get("grandma")).toEqual({ x: 20, y: at(10 * 60), height: 271.2 });
    expect(spots.get("call")?.height).toBe(calendarStickerSize.height);
  });

  it("moves an event a step right of an earlier one it overlaps, as the design's afternoon", () => {
    const spots = layOutDay(a4Portrait, [
      event("swimming", 17 * 60 + 45, 18 * 60 + 45),
      event("piano", 17 * 60, 17 * 60 + 45),
      event("dentist", 16 * 60 + 30, 17 * 60 + 30),
    ]);

    expect(spots.get("dentist")?.x).toBe(20);
    expect(spots.get("piano")?.x).toBe(36);
    expect(spots.get("swimming")?.x).toBe(20);
  });

  it("steps past the furthest event it overlaps, up to what the column allows", () => {
    const spots = layOutDay(a4Portrait, [
      event("a", 9 * 60, 13 * 60),
      event("b", 10 * 60, 13 * 60),
      event("c", 11 * 60, 13 * 60),
      event("d", 11 * 60 + 30, 13 * 60),
      event("e", 12 * 60, 13 * 60),
    ]);

    expect(["a", "b", "c", "d", "e"].map((key) => spots.get(key)?.x)).toEqual([20, 36, 52, 68, 68]);
    for (const spot of spots.values()) {
      expect(spot.x + calendarStickerSize.width).toBeLessThanOrEqual(270);
    }
  });

  it("settles events that start together by their keys", () => {
    const spots = layOutDay(a4Portrait, [event("b", 9 * 60, 10 * 60), event("a", 9 * 60, 10 * 60)]);

    expect(spots.get("a")?.x).toBe(20);
    expect(spots.get("b")?.x).toBe(36);
  });

  it("moves a task a step right of an earlier event it overlaps, keeping the task's own height", () => {
    const spots = layOutDay(a4Portrait, [
      event("dentist", 16 * 60 + 30, 17 * 60 + 30),
      task("bins", 17 * 60),
    ]);

    expect(spots.get("dentist")?.x).toBe(20);
    expect(spots.get("bins")).toEqual({ x: 36, y: at(17 * 60), height: 0 });
  });

  it("moves tasks at the same time a step right of each other, settled by their keys", () => {
    const spots = layOutDay(a4Portrait, [task("shop", 10 * 60), task("call", 10 * 60)]);

    expect(spots.get("call")).toEqual({ x: 20, y: at(10 * 60), height: 0 });
    expect(spots.get("shop")).toEqual({ x: 36, y: at(10 * 60), height: 0 });
  });

  it("moves an event a step right of an earlier task whose sticker it overlaps", () => {
    const spots = layOutDay(a4Portrait, [
      task("bins", 9 * 60),
      event("walk", 9 * 60 + 15, 10 * 60),
      event("lunch", 13 * 60, 14 * 60),
    ]);

    expect(spots.get("bins")?.x).toBe(20);
    expect(spots.get("walk")?.x).toBe(36);
    expect(spots.get("lunch")?.x).toBe(20);
  });

  it("leaves a task at the left once the sticker before it has ended", () => {
    const below = at(9 * 60) + calendarStickerSize.height;
    const later: OnDayPage = {
      key: "later",
      place: "timeline",
      kind: "task",
      top: below,
      bottom: below,
    };
    const spots = layOutDay(a4Portrait, [task("early", 9 * 60), later]);

    expect(spots.get("later")?.x).toBe(20);
  });

  it("steps tasks no further right than the column allows", () => {
    const keys = ["a", "b", "c", "d", "e"];
    const spots = layOutDay(
      a4Portrait,
      keys.map((key) => task(key, 12 * 60)),
    );

    expect(keys.map((key) => spots.get(key)?.x)).toEqual([20, 36, 52, 68, 68]);
  });

  it("keeps a sticker at the end of the timeline on the page", () => {
    const spots = layOutDay(a4Portrait, [
      { key: "late", place: "timeline", kind: "task", top: at(22 * 60), bottom: at(22 * 60) },
    ]);

    expect((spots.get("late")?.y ?? 0) + calendarStickerSize.height).toBeLessThanOrEqual(
      a4Portrait.height,
    );
  });

  it("puts events over several days first in the head, then the rest on the second slot", () => {
    const spots = layOutDay(a4Portrait, [
      { key: "party", place: "head", severalDays: false, firstDay: "2026-12-05" },
      { key: "gran", place: "head", severalDays: true, firstDay: "2026-12-04" },
      { key: "fair", place: "head", severalDays: false, firstDay: "2026-12-05" },
    ]);

    expect(spots.get("gran")).toEqual({ x: 20, y: 58, height: 0 });
    expect(spots.get("fair")).toEqual({ x: 20, y: 92, height: 0 });
    expect(spots.get("party")).toEqual({ x: 20, y: 92, height: 0 });
  });
});

describe("planCalendarStickers", () => {
  const dinner: DayShowing[] = [
    { date: "2026-12-02", place: "timeline", from: 19 * 60, to: 20 * 60 },
  ];

  it("places an event on its day page at its time, creating the page", () => {
    const plan = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: dinner,
      stickers: [],
      pages: new Map(),
    });

    expect(plan.pages).toEqual([{ pageId: day, kind: "day", size: a4Portrait }]);
    expect(plan.place).toEqual([
      {
        stickerId: expect.any(String),
        pageId: day,
        x: 20,
        y: at(19 * 60),
        height: 45.2,
        occurrence: "2026-12-02",
      },
    ]);
    expect(plan.move).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  it("places a task a step right of another task at the same time", () => {
    const call = sticker({ itemId: "call", kind: "task", y: at(19 * 60) });
    const plan = planCalendarStickers({
      itemId: "shop",
      kind: "task",
      days: [{ date: "2026-12-02", place: "timeline", from: 19 * 60, to: 19 * 60 }],
      stickers: [call],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(plan.place).toEqual([
      {
        stickerId: expect.any(String),
        pageId: day,
        x: 36,
        y: at(19 * 60),
        height: 0,
        occurrence: "2026-12-02",
      },
    ]);
  });

  it("places a step right of an earlier event it overlaps, hidden ones included", () => {
    const hidden = sticker({ y: at(18 * 60 + 30), height: 2 * 45.2 });
    const plan = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: dinner,
      stickers: [hidden],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(plan.pages).toEqual([]);
    expect(plan.place[0]?.x).toBe(36);
  });

  it("changes nothing when the item's sticker already sits where it goes", () => {
    const placed = sticker({ itemId: "dinner", y: at(19 * 60), height: 45.2 });
    const plan = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: dinner,
      stickers: [placed],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(plan).toEqual({ pages: [], place: [], move: [], remove: [] });
  });

  it("moves its sticker to its new time, and to the head once it's all day", () => {
    const placed = sticker({ itemId: "dinner", y: at(19 * 60), height: 45.2 });
    const later = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: [{ date: "2026-12-02", place: "timeline", from: 20 * 60, to: 22 * 60 }],
      stickers: [placed],
      pages: new Map([[day, a4Portrait]]),
    });
    const allDay = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: [{ date: "2026-12-02", place: "head" }],
      stickers: [placed],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(later.move).toEqual([
      { stickerId: placed.id, x: 20, y: at(20 * 60), height: 2 * 45.2, occurrence: "2026-12-02" },
    ]);
    expect(allDay.move).toEqual([
      { stickerId: placed.id, x: 20, y: 58, height: 0, occurrence: "2026-12-02" },
    ]);
  });

  it("places an event over several days on each of its days", () => {
    const plan = planCalendarStickers({
      itemId: "gran",
      kind: "event",
      days: [
        { date: "2026-12-04", place: "head" },
        { date: "2026-12-05", place: "head" },
      ],
      stickers: [],
      pages: new Map(),
    });

    expect(plan.pages.map(({ pageId }) => pageId)).toEqual(["day:2026-12-04", "day:2026-12-05"]);
    expect(plan.place.map(({ pageId, occurrence, y }) => [pageId, occurrence, y])).toEqual([
      ["day:2026-12-04", "2026-12-04", 58],
      ["day:2026-12-05", "2026-12-05", 58],
    ]);
  });

  it("takes the first slot from an all-day event of one day, as one over several days", () => {
    const party = sticker({
      itemId: "party",
      y: 58,
      occurrence: "2026-12-05",
      pageId: "day:2026-12-05",
    });
    const plan = planCalendarStickers({
      itemId: "gran",
      kind: "event",
      days: [
        { date: "2026-12-04", place: "head" },
        { date: "2026-12-05", place: "head" },
      ],
      stickers: [party],
      pages: new Map(),
    });

    expect(plan.place.find(({ occurrence }) => occurrence === "2026-12-05")?.y).toBe(58);
  });

  it("removes its stickers on other days, and on week and month pages", () => {
    const yesterday = sticker({
      itemId: "bins",
      pageId: "day:2026-12-01",
      occurrence: "2026-12-01",
    });
    const onWeek = sticker({ itemId: "bins", pageId: week });
    const onMonth = sticker({ itemId: "bins", pageId: month });
    const plan = planCalendarStickers({
      itemId: "bins",
      kind: "task",
      days: [{ date: "2026-12-02", place: "timeline", from: 19 * 60, to: 19 * 60 }],
      stickers: [yesterday, onWeek, onMonth],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(plan.place).toHaveLength(1);
    expect(plan.remove.sort()).toEqual([yesterday.id, onWeek.id, onMonth.id].sort());
  });

  it("removes a task's sticker once it has no time", () => {
    const placed = sticker({ itemId: "bins", kind: "task" });
    const plan = planCalendarStickers({
      itemId: "bins",
      kind: "task",
      days: [],
      stickers: [placed],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(plan.remove).toEqual([placed.id]);
  });

  it("leaves the stickers on kept days, as a repeating task's ticked days, but not on weeks", () => {
    const ticked = sticker({ itemId: "bins", pageId: "day:2026-12-01", occurrence: "2026-12-01" });
    const onWeek = sticker({ itemId: "bins", pageId: week, occurrence: "2026-12-01" });
    const plan = planCalendarStickers({
      itemId: "bins",
      kind: "task",
      days: [{ date: "2026-12-08", place: "timeline", from: 19 * 60, to: 19 * 60 }],
      kept: new Set(["2026-12-01"]),
      stickers: [ticked, onWeek],
      pages: new Map(),
    });

    expect(plan.place.map(({ occurrence }) => occurrence)).toEqual(["2026-12-08"]);
    expect(plan.remove).toEqual([onWeek.id]);
  });

  it("lays it out among the other items as they show on the day, given their days", () => {
    const later = sticker({ itemId: "film", x: 20, y: at(19 * 60 + 30), height: 90.4 });
    const days = (itemId: string): DayShowing[] | null =>
      itemId === "film"
        ? [{ date: "2026-12-02", place: "timeline", from: 19 * 60 + 30, to: 21 * 60 + 30 }]
        : null;
    const plan = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: dinner,
      stickers: [{ ...later, y: 600 }],
      pages: new Map([[day, a4Portrait]]),
      daysOf: days,
    });

    expect(plan.place[0]).toMatchObject({ x: 20, y: at(19 * 60) });
  });

  it("removes extra stickers of the item on the same day", () => {
    const first = sticker({ itemId: "dinner", y: at(19 * 60), height: 45.2 });
    const second = sticker({ itemId: "dinner", y: at(19 * 60), height: 45.2 });
    const plan = planCalendarStickers({
      itemId: "dinner",
      kind: "event",
      days: dinner,
      stickers: [first, second],
      pages: new Map([[day, a4Portrait]]),
    });

    expect(plan.move).toEqual([]);
    expect(plan.remove).toEqual([second.id]);
  });
});

describe("onDayPageOf", () => {
  const head = (date: string): DayShowing => ({ date, place: "head" });

  it("puts an all-day event in the head, as lasting several days, from its first", () => {
    const days = [head("2026-12-01"), head("2026-12-02")];

    expect(onDayPageOf("away", "event", head("2026-12-02"), days, timeline)).toEqual({
      key: "away",
      place: "head",
      severalDays: true,
      firstDay: "2026-12-01",
    });
    expect(
      onDayPageOf("party", "event", head("2026-12-02"), [head("2026-12-02")], timeline),
    ).toEqual({ key: "party", place: "head", severalDays: false, firstDay: "2026-12-02" });
  });

  it("puts an event on the timeline from the height of its start to that of its end, and a task at its time", () => {
    const evening: DayShowing = {
      date: "2026-12-02",
      place: "timeline",
      from: 19 * 60,
      to: 21 * 60,
    };

    expect(onDayPageOf("dinner", "event", evening, [evening], timeline)).toEqual({
      key: "dinner",
      place: "timeline",
      kind: "event",
      top: heightOfTime(timeline, 19 * 60),
      bottom: heightOfTime(timeline, 21 * 60),
    });
    expect(onDayPageOf("bins", "task", evening, [evening], timeline)).toMatchObject({
      kind: "task",
      bottom: heightOfTime(timeline, 19 * 60),
    });
  });
});

describe("onDayPageFrom", () => {
  it("reads a sticker on the timeline as running from its top down its height", () => {
    const hidden = sticker({ itemId: "hidden", y: at(9 * 60), height: 90.4 });

    expect(onDayPageFrom(hidden, [hidden], timeline)).toEqual({
      key: "hidden",
      place: "timeline",
      kind: "event",
      top: at(9 * 60),
      bottom: at(9 * 60) + 90.4,
    });
    expect(onDayPageFrom({ ...hidden, kind: "task" }, [hidden], timeline)).toMatchObject({
      kind: "task",
    });
  });

  it("reads a sticker in the head as lasting several days when its item is on other days' pages", () => {
    const first = sticker({
      itemId: "away",
      pageId: "day:2026-12-01",
      occurrence: "2026-12-01",
      y: 58,
    });
    const second = sticker({ itemId: "away", y: 58 });
    const onAWeek = sticker({ itemId: "party", pageId: week, occurrence: "2026-12-01", y: 58 });
    const party = sticker({ itemId: "party", y: 92 });

    expect(onDayPageFrom(second, [first, second], timeline)).toEqual({
      key: "away",
      place: "head",
      severalDays: true,
      firstDay: "2026-12-01",
    });
    expect(onDayPageFrom(party, [onAWeek, party], timeline)).toEqual({
      key: "party",
      place: "head",
      severalDays: false,
      firstDay: "2026-12-02",
    });
  });
});

describe("sitsAt", () => {
  it("says a sticker sits at a spot to within a hundredth of a point, its height too", () => {
    const placed = { x: 20, y: 280.6, height: 45.2 };

    expect(sitsAt(placed, { x: 20.004, y: 280.6, height: 45.2 })).toBe(true);
    expect(sitsAt(placed, { x: 20.02, y: 280.6, height: 45.2 })).toBe(false);
    expect(sitsAt(placed, { x: 20, y: 280.6, height: 90.4 })).toBe(false);
  });
});

describe("layOutDayPage", () => {
  const evening = (from: number, to: number): DayShowing[] => [
    { date: "2026-12-02", place: "timeline", from, to },
  ];

  it("moves each sticker to where its item's day puts it, among the others on the page", () => {
    const dinner = sticker({ itemId: "dinner", y: at(19 * 60), height: 45.2 });
    const film = sticker({ itemId: "film", y: at(19 * 60 + 30), height: 90.4 });
    const days = new Map([
      ["dinner", evening(19 * 60, 20 * 60)],
      ["film", evening(19 * 60 + 30, 21 * 60 + 30)],
    ]);

    const moves = layOutDayPage(day, a4Portrait, [dinner, film], (id) => days.get(id) ?? null);

    expect(moves).toEqual([{ sticker: film, spot: { x: 36, y: at(19 * 60 + 30), height: 90.4 } }]);
  });

  it("moves aside a task whose sticker lies on another task's at the same time", () => {
    const morning: DayShowing[] = [{ date: "2026-12-02", place: "timeline", from: 600, to: 600 }];
    const call = sticker({ itemId: "call", kind: "task", y: at(10 * 60) });
    const shop = sticker({ itemId: "shop", kind: "task", y: at(10 * 60) });

    const moves = layOutDayPage(day, a4Portrait, [shop, call], () => morning);

    expect(moves).toEqual([{ sticker: shop, spot: { x: 36, y: at(10 * 60), height: 0 } }]);
  });

  it("lays out a sticker of an item it doesn't know from where it sits", () => {
    const hidden = sticker({ itemId: "hidden", x: 20, y: at(19 * 60), height: 90.4 });
    const dinner = sticker({ itemId: "dinner", x: 20, y: at(19 * 60 + 30), height: 45.2 });
    const days = (id: string) => (id === "dinner" ? evening(19 * 60 + 30, 20 * 60 + 30) : null);

    const moves = layOutDayPage(day, a4Portrait, [hidden, dinner], days);

    expect(moves).toEqual([
      { sticker: dinner, spot: { x: 36, y: at(19 * 60 + 30), height: 45.2 } },
    ]);
  });

  it("leaves the stickers on other pages, and those that sit where they go", () => {
    const onOtherDay = sticker({ itemId: "dinner", pageId: "day:2026-12-03", y: 600 });
    const sitting = sticker({ itemId: "film", y: at(19 * 60), height: 45.2 });
    const days = (id: string) => (id === "film" ? evening(19 * 60, 20 * 60) : null);

    expect(layOutDayPage(day, a4Portrait, [onOtherDay, sitting], days)).toEqual([]);
  });
});

describe("afterPlan", () => {
  it("lets the next item's plan place around the stickers just planned", () => {
    const pages = new Map([[day, a4Portrait]]);
    const first = planCalendarStickers({
      itemId: "dentist",
      kind: "event",
      days: [{ date: "2026-12-02", place: "timeline", from: 16 * 60 + 30, to: 17 * 60 + 30 }],
      stickers: [],
      pages,
    });
    const stickers = afterPlan([], { id: "dentist", kind: "event" }, first);
    const second = planCalendarStickers({
      itemId: "piano",
      kind: "event",
      days: [{ date: "2026-12-02", place: "timeline", from: 17 * 60, to: 17 * 60 + 45 }],
      stickers,
      pages,
    });

    expect(stickers).toEqual([
      expect.objectContaining({ itemId: "dentist", kind: "event", height: 45.2, x: 20 }),
    ]);
    expect(second.place[0]?.x).toBe(36);
  });

  it("moves and removes stickers as the plan says", () => {
    const moved = sticker({ itemId: "dinner" });
    const removed = sticker({ itemId: "dinner", pageId: week });
    const after = afterPlan(
      [moved, removed],
      { id: "dinner", kind: "event" },
      {
        pages: [],
        place: [],
        move: [{ stickerId: moved.id, x: 36, y: 400, height: 50, occurrence: "2026-12-02" }],
        remove: [removed.id],
      },
    );

    expect(after).toEqual([{ ...moved, x: 36, y: 400, height: 50 }]);
  });
});
