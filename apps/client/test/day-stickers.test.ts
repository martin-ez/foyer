import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, dayPageId, dayTimeline, heightOfTime } from "@foyer/shared";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  type Sticker,
  StickerKind,
  StickerSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { describe, expect, it } from "vitest";
import {
  allDayOn,
  countOnDay,
  countsByDay,
  describeCounts,
  drawnOnPage,
  eventsOnDay,
  monthStickers,
  moreInHead,
  weekDayColumns,
  weekStickers,
} from "../src/calendar/day-stickers";

const date = "2026-11-18";
const timeline = dayTimeline(a4Portrait);
const heightAt = (minutes: number) => heightOfTime(timeline, minutes);
const at = (day: string, hours: number) =>
  new Date(
    Number(day.slice(0, 4)),
    Number(day.slice(5, 7)) - 1,
    Number(day.slice(8)),
    hours,
  ).getTime();

function sticker(fields: MessageInitShape<typeof StickerSchema> & { itemId: string }): Sticker {
  return create(StickerSchema, {
    id: `sticker-${fields.itemId}`,
    pageId: dayPageId(date),
    kind: StickerKind.EVENT,
    occurrence: date,
    x: 20,
    y: 58,
    ...fields,
  });
}

function event(id: string, from: number, to: number): Item {
  return create(ItemSchema, {
    id,
    kind: ItemKind.EVENT,
    title: "Dentist",
    startsAt: timestampFromMs(from),
    endsAt: timestampFromMs(to),
  });
}

function task(id: string, on: string): Item {
  return create(ItemSchema, { id, kind: ItemKind.TASK, title: "Bins", date: on });
}

function bill(id: string, on: string, paidByHand = true): Item {
  const repeat = "FREQ=MONTHLY";
  return create(ItemSchema, {
    id,
    kind: ItemKind.BUDGET,
    title: "Rent",
    date: on,
    repeat,
    paidByHand,
  });
}

describe("drawnOnPage", () => {
  it("draws an event it sees from its start to its end by this device's clock, wherever it was put", () => {
    const dentist = event("dentist", at(date, 9), at(date, 11));
    const placed = sticker({ itemId: "dentist", x: 36, y: heightAt(14 * 60), height: 30 });

    expect(drawnOnPage(placed, dentist)).toEqual({
      at: { x: 36, y: heightAt(9 * 60) },
      reach: heightAt(11 * 60) - heightAt(9 * 60),
    });
  });

  it("draws an event it can't see where the household put it, down the height it gave", () => {
    const placed = sticker({ itemId: "hidden", y: heightAt(9 * 60), height: 90.4 });

    expect(drawnOnPage(placed, undefined)).toEqual({
      at: { x: 20, y: heightAt(9 * 60) },
      reach: 90.4,
    });
  });

  it("draws a sticker in the head, a task's, and one on another page at its kind's own height", () => {
    const dentist = event("dentist", at(date, 9), at(date, 11));
    const inTheHead = sticker({ itemId: "dentist", y: 58 });
    const atItsTime = sticker({ itemId: "bins", kind: StickerKind.TASK, y: heightAt(8 * 60) });
    const elsewhere = sticker({ itemId: "dentist", pageId: "space:inbox:1", y: 300, height: 0 });

    expect(drawnOnPage(inTheHead, dentist)).toEqual({ at: { x: 20, y: 58 }, reach: null });
    expect(drawnOnPage(atItsTime, task("bins", date))).toEqual({
      at: { x: 20, y: heightAt(8 * 60) },
      reach: null,
    });
    expect(drawnOnPage(elsewhere, dentist)).toEqual({ at: { x: 20, y: 300 }, reach: null });
  });
});

describe("weekStickers", () => {
  it("draws each of a week's days' stickers in its day's column, and leaves out other days'", () => {
    const wednesday = sticker({ itemId: "wednesday", y: 58 });
    const friday = sticker({ itemId: "friday", pageId: dayPageId("2026-11-20"), y: 92 });
    const nextWeek = sticker({ itemId: "next", pageId: dayPageId("2026-11-23") });

    const drawn = weekStickers("2026-11-16", [wednesday, friday, nextWeek], new Map());

    expect(drawn.map(({ sticker: { itemId, x, y } }) => ({ itemId, x, y }))).toEqual([
      { itemId: "wednesday", x: 2 * 280 + 20, y: 58 },
      { itemId: "friday", x: 4 * 280 + 20, y: 92 },
    ]);
  });

  it("draws an event in its column as long as it is on its day's page", () => {
    const dentist = event("dentist", at(date, 9), at(date, 11));
    const placed = sticker({ itemId: "dentist", y: heightAt(9 * 60) });

    const [drawn] = weekStickers("2026-11-16", [placed], new Map([["dentist", dentist]]));

    expect(drawn?.reach).toBeCloseTo(heightAt(11 * 60) - heightAt(9 * 60));
  });
});

describe("weekDayColumns", () => {
  it("lays each day's left column in its column of the week, as tall as the day's page", () => {
    const days = weekDayColumns("2026-11-16");

    expect(days.map(({ pageId }) => pageId)).toEqual([
      "day:2026-11-16",
      "day:2026-11-17",
      "day:2026-11-18",
      "day:2026-11-19",
      "day:2026-11-20",
      "day:2026-11-21",
      "day:2026-11-22",
    ]);
    expect(days[2]?.box).toEqual({ x: 560, y: 0, width: 270, height: a4Portrait.height });
  });
});

describe("monthStickers", () => {
  it("draws the first two all-day events of each day in its square's slots, in their heads' order", () => {
    const first = sticker({ itemId: "first", y: 58 });
    const second = sticker({ itemId: "second", y: 92 });
    const piled = sticker({ itemId: "piled", id: "sticker-z", y: 92 });
    const timed = sticker({ itemId: "timed", y: heightAt(9 * 60) });

    const drawn = monthStickers("2026-11", [timed, piled, second, first]);

    const square = { x: 2 * 248, y: 3 * 158 };
    expect(drawn.map(({ sticker: { itemId, x, y } }) => ({ itemId, x, y }))).toEqual([
      { itemId: "first", x: square.x + 20, y: square.y + 40 },
      { itemId: "second", x: square.x + 20, y: square.y + 76 },
    ]);
  });

  it("draws those of the days of other months that share its weeks, and leaves out the rest", () => {
    const inItsWeeks = sticker({ itemId: "december", pageId: dayPageId("2026-12-01") });
    const past = sticker({ itemId: "later", pageId: dayPageId("2026-12-07") });

    const drawn = monthStickers("2026-11", [inItsWeeks, past]);

    expect(drawn.map(({ sticker: { itemId, x, y } }) => ({ itemId, x, y }))).toEqual([
      { itemId: "december", x: 248 + 20, y: 5 * 158 + 40 },
    ]);
  });
});

describe("moreInHead", () => {
  it("counts the all-day events past a day's two slots, its own alone", () => {
    const heads = ["a", "b", "c", "d"].map((itemId) => sticker({ itemId, y: 92 }));
    const timed = sticker({ itemId: "timed", y: heightAt(9 * 60) });
    const otherDay = sticker({ itemId: "other", pageId: dayPageId("2026-11-19"), y: 92 });

    expect(moreInHead(date, [...heads, timed, otherDay])).toBe(2);
    expect(moreInHead(date, heads.slice(0, 2))).toBe(0);
  });
});

describe("allDayOn", () => {
  it("counts the all-day events in its head, and nothing on its timeline or on other days", () => {
    const heads = ["a", "b", "c"].map((itemId) => sticker({ itemId, y: 92 }));
    const timed = sticker({ itemId: "timed", y: heightAt(9 * 60) });
    const otherDay = sticker({ itemId: "other", pageId: dayPageId("2026-11-19"), y: 58 });

    expect(allDayOn(date, [...heads, timed, otherDay])).toBe(3);
    expect(allDayOn("2026-11-20", heads)).toBe(0);
  });
});

describe("countOnDay", () => {
  it("counts the tasks it sees dated on a day, with a time or not, those on its page, and its events", () => {
    const dentist = event("dentist", at(date, 9), at(date, 10));
    const items = [
      task("undated", ""),
      task("timeless", date),
      task("timed", date),
      task("ticked", "2026-11-25"),
      task("elsewhere", "2026-11-19"),
      dentist,
    ];
    const stickers = [
      sticker({ itemId: "timed", kind: StickerKind.TASK, y: heightAt(9 * 60) }),
      sticker({ itemId: "ticked", kind: StickerKind.TASK, y: heightAt(7 * 60) }),
      sticker({ itemId: "dentist", y: 58 }),
      sticker({ itemId: "hidden", y: heightAt(10 * 60) }),
      sticker({ itemId: "elsewhere", pageId: dayPageId("2026-11-19") }),
    ];

    expect(countOnDay(date, items, stickers)).toEqual({ tasks: 3, events: 1 });
  });

  it("counts a bill paid by hand due on a day as a task, and leaves out one paid automatically", () => {
    const items = [bill("rent", date), bill("water", date, false), bill("phone", "2026-11-19")];

    expect(countOnDay(date, items, [])).toEqual({ tasks: 1, events: 0 });
    expect(countsByDay(items, [])).toEqual(
      new Map([
        [date, { tasks: 1, events: 0 }],
        ["2026-11-19", { tasks: 1, events: 0 }],
      ]),
    );
  });
});

describe("countsByDay", () => {
  it("counts every day with something on it as countOnDay counts it, and leaves out the rest", () => {
    const items = [
      task("undated", ""),
      task("timeless", date),
      task("timed", date),
      task("ticked", "2026-11-25"),
      task("elsewhere", "2026-11-19"),
      event("dentist", at(date, 9), at(date, 10)),
    ];
    const stickers = [
      sticker({ itemId: "timed", kind: StickerKind.TASK, y: heightAt(9 * 60) }),
      sticker({ itemId: "ticked", kind: StickerKind.TASK, y: heightAt(7 * 60) }),
      sticker({ itemId: "dentist", y: 58 }),
      sticker({ itemId: "hidden", y: heightAt(10 * 60) }),
      sticker({ itemId: "elsewhere", pageId: dayPageId("2026-11-19") }),
    ];

    const counts = countsByDay(items, stickers);

    expect([...counts.keys()].sort()).toEqual(["2026-11-18", "2026-11-19", "2026-11-25"]);
    for (const day of counts.keys()) {
      expect(counts.get(day)).toEqual(countOnDay(day, items, stickers));
    }
  });
});

describe("describeCounts", () => {
  it("says how many tasks and events, leaving out what there's none of", () => {
    expect(describeCounts({ tasks: 2, events: 1 })).toEqual(["2 tasks", "1 event"]);
    expect(describeCounts({ tasks: 0, events: 3 })).toEqual(["3 events"]);
    expect(describeCounts({ tasks: 0, events: 0 })).toEqual([]);
  });
});

describe("eventsOnDay", () => {
  it("names the events it sees on a day's page, top to bottom, once each", () => {
    const named = (id: string, title: string) => ({ ...event(id, 0, 0), title });
    const items = new Map(
      [
        named("swimming", "Swimming"),
        named("gran", "Gran staying"),
        named("dentist", "Dentist"),
        task("bins", date),
      ].map((item) => [item.id, item]),
    );
    const stickers = [
      sticker({ itemId: "swimming", y: heightAt(17 * 60) }),
      sticker({ itemId: "dentist", y: heightAt(9 * 60) }),
      sticker({ id: "gran-again", itemId: "gran", y: heightAt(12 * 60) }),
      sticker({ itemId: "gran", y: 58 }),
      sticker({ itemId: "bins", kind: StickerKind.TASK, y: heightAt(8 * 60) }),
      sticker({ itemId: "hidden", y: heightAt(10 * 60) }),
      sticker({ itemId: "dentist", id: "next-day", pageId: dayPageId("2026-11-19") }),
    ];

    expect(eventsOnDay(date, items, stickers)).toEqual(["Gran staying", "Dentist", "Swimming"]);
    expect(eventsOnDay("2026-11-20", items, stickers)).toEqual([]);
  });
});
