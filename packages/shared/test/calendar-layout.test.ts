import {
  a4Portrait,
  addDays,
  type Box,
  type CalendarLayout,
  calendarLayout,
  calendarPageOf,
  calendarStickerSize,
  dayColumn,
  dayLayout,
  heightOfTime,
  inHead,
  monthLayout,
  monthPageSize,
  monthSquare,
  type RuledLine,
  timeAtHeight,
  timelineStep,
  timeOfDay,
  weekLayout,
  weekPageSize,
  weeksIn,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";

function within(box: Box, page: { width: number; height: number }) {
  return (
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= page.width + 0.001 &&
    box.y + box.height <= page.height + 0.001
  );
}

function inside(inner: Box, outer: Box) {
  return (
    inner.x >= outer.x - 0.001 &&
    inner.y >= outer.y - 0.001 &&
    inner.x + inner.width <= outer.x + outer.width + 0.001 &&
    inner.y + inner.height <= outer.y + outer.height + 0.001
  );
}

function overlaps(a: Box, b: Box) {
  const apart = 0.001;
  return (
    a.x + apart < b.x + b.width &&
    b.x + apart < a.x + a.width &&
    a.y + apart < b.y + b.height &&
    b.y + apart < a.y + a.height
  );
}

function rowsOf(layout: CalendarLayout) {
  return new Set(layout.days.map(({ box }) => box.y)).size;
}

describe("monthPageSize", () => {
  it("fits seven squares across and a row for each week the month touches", () => {
    expect(weeksIn("2026-11")).toBe(6);
    expect(weeksIn("2026-12")).toBe(5);
    expect(weeksIn("2027-02")).toBe(4);
    expect(monthPageSize("2026-12")).toEqual({ width: 1728, height: 782 });
    expect(monthPageSize("2026-11")).toEqual({ width: 1728, height: 940 });
    expect(monthPageSize("2027-02")).toEqual({ width: 1728, height: 624 });
  });
});

describe("monthLayout", () => {
  const size = monthPageSize("2026-11");
  const november = monthLayout("2026-11", size);

  it("puts every day of the month on the page, once, in order, between the days of the months around it that share its weeks", () => {
    const own = november.days.filter(({ otherMonth }) => !otherMonth);

    expect(own.map(({ date }) => date)).toEqual(
      Array.from({ length: 30 }, (_, day) => `2026-11-${String(day + 1).padStart(2, "0")}`),
    );
    expect(november.days.map(({ date }) => date)).toEqual(
      Array.from({ length: 42 }, (_, day) => addDays("2026-10-26", day)),
    );
    for (const { box, label } of november.days) {
      expect(within(box, size)).toBe(true);
      expect(label && inside(label, box)).toBe(true);
    }
  });

  it("gives each day a square of 240 by 150 points, 8 apart, Monday first", () => {
    const boxOf = (date: string) => november.days.find((day) => day.date === date)?.box;

    expect(boxOf("2026-11-01")).toEqual({ x: 6 * 248, y: 0, width: 240, height: 150 });
    expect(boxOf("2026-11-02")).toEqual({ x: 0, y: 158, width: 240, height: 150 });
    expect(boxOf("2026-11-17")?.x).toBe(248);
  });

  it("gives each week the month touches a row, and shades the days of other months", () => {
    const otherMonths = november.days.filter(({ otherMonth }) => otherMonth);
    const shaded = november.ruling.sheets?.filter(({ shaded }) => shaded);

    expect(rowsOf(november)).toBe(6);
    expect(otherMonths.map(({ date }) => date)).toEqual([
      ...["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"],
      ...["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"],
    ]);
    expect(shaded).toEqual(
      otherMonths.map(({ box }) => box).map((box) => ({ ...box, shaded: true })),
    );
    expect(rowsOf(monthLayout("2027-02", monthPageSize("2027-02")))).toBe(4);
  });

  it("makes each day a sheet of its own, apart from the others, and every one on the page", () => {
    const sheets = november.ruling.sheets ?? [];

    expect(sheets.map(({ x, y, width, height }) => ({ x, y, width, height }))).toEqual(
      november.days.map(({ box }) => box),
    );
    expect(sheets.every((box) => within(box, size))).toBe(true);
    expect(sheets.some((a, i) => sheets.some((b, j) => i < j && overlaps(a, b)))).toBe(false);
  });

  it("fits two all-day events and the counts in a square, below its date", () => {
    const square = { x: 0, y: 0, width: 240, height: 150 };
    const [first, second] = monthSquare.slots;
    const sticker = (at: { x: number; y: number }) => ({ ...at, ...calendarStickerSize });

    expect(first && second).toBeTruthy();
    if (!first || !second) return;
    expect(inside(sticker(first), square)).toBe(true);
    expect(inside(sticker(second), square)).toBe(true);
    expect(overlaps(sticker(first), sticker(second))).toBe(false);
    expect(first.y).toBeGreaterThanOrEqual(monthSquare.date.y + monthSquare.date.height);
    expect(monthSquare.counts.y).toBeGreaterThanOrEqual(second.y + calendarStickerSize.height);
    expect(inside(monthSquare.counts, square)).toBe(true);
  });
});

describe("weekLayout", () => {
  const week = weekLayout("2026-12-28", weekPageSize);

  it("is seven day pages' left columns side by side, with a band of 200 points below", () => {
    expect(weekPageSize).toEqual({ width: 1950, height: 1041.89 });
    expect(week.days.map(({ box }) => box)).toEqual(
      Array.from({ length: 7 }, (_, index) => ({
        x: index * 280,
        y: 0,
        width: dayColumn.width,
        height: a4Portrait.height,
      })),
    );
    expect(week.band).toEqual({
      x: 0,
      y: a4Portrait.height,
      width: 1950,
      height: expect.closeTo(200),
    });
  });

  it("puts the week's seven days side by side, from Monday, across months and years", () => {
    expect(week.days.map(({ date }) => date)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    expect(rowsOf(week)).toBe(1);
  });

  it("names each day in its column's head, where its day page names it", () => {
    for (const { label, box } of week.days) {
      expect(label && inside(label, box)).toBe(true);
      expect(label?.y).toBe(dayColumn.date.y);
      expect((label?.x ?? 0) - box.x).toBe(dayColumn.date.x);
    }
  });

  it("rules each column as its day page is ruled", () => {
    const day = dayLayout("2026-12-28", a4Portrait);
    const along = ({ from }: RuledLine) => ({
      from: { x: dayColumn.inset, y: from.y },
      to: { x: dayColumn.width, y: from.y },
    });
    for (const line of day.ruling.lines) expect(week.ruling.lines).toContainEqual(along(line));
    for (const guide of day.ruling.guides) expect(week.ruling.guides).toContainEqual(along(guide));
    expect(week.ruling.margins).toEqual([]);
  });

  it("makes each day's column a sheet of its own, with the desk between them", () => {
    expect(week.ruling.sheets).toEqual(week.days.map(({ box }) => box));
  });

  it("rules its band across the page, 40 points below the columns and then every 48", () => {
    const band = week.ruling.lines.filter(({ from }) => from.y > a4Portrait.height);

    expect(band).toHaveLength(4);
    band.forEach(({ from, to }, row) => {
      expect(from.y - a4Portrait.height).toBeCloseTo(40 + row * 48);
      expect(from.x).toBe(0);
      expect(to.x).toBe(weekPageSize.width);
    });
  });
});

describe("dayLayout", () => {
  const day = calendarLayout("day:2026-12-02", a4Portrait);

  it("gives the whole page to its day, with the date in its head", () => {
    expect(day?.days).toEqual([
      { date: "2026-12-02", label: dayColumn.date, box: { x: 0, y: 0, ...a4Portrait } },
    ]);
    expect(day && inside(dayColumn.date, day.head?.box ?? { x: 0, y: 0, width: 0, height: 0 }));
  });

  it("has a head of 128 points over its left column, with two slots at 20 points", () => {
    expect(day?.head?.box).toEqual({ x: 0, y: 0, width: 270, height: 128 });
    expect(day?.head?.slots).toEqual([
      { x: 20, y: 58 },
      { x: 20, y: 92 },
    ]);
    const [first, second] = day?.head?.slots ?? [];
    expect((second?.y ?? 0) - (first?.y ?? 0)).toBeGreaterThanOrEqual(calendarStickerSize.height);
    expect((second?.y ?? 0) + calendarStickerSize.height).toBeLessThanOrEqual(128);
  });

  it("rules its head across the page, and each hour fainter", () => {
    expect(day?.ruling.lines.map(({ from }) => from.y)).toEqual([128]);
    expect(day?.ruling.guides.map(({ from }) => from.y)).toEqual(
      day?.timeline?.hours.map(({ y }) => y),
    );
    for (const { from, to } of [...(day?.ruling.lines ?? []), ...(day?.ruling.guides ?? [])]) {
      expect(from.x).toBe(12);
      expect(to.x).toBeCloseTo(a4Portrait.width - 12);
    }
  });

  it("is one sheet", () => {
    expect(day?.ruling.sheets).toBeUndefined();
  });

  it("marks its left column with a margin line down the page", () => {
    expect(day?.ruling.margins).toEqual([
      { from: { x: 270, y: 0 }, to: { x: 270, y: a4Portrait.height } },
    ]);
  });

  it("is no calendar page of another kind", () => {
    expect(calendarPageOf("day:2026-12-02")).toEqual({ kind: "day", date: "2026-12-02" });
    expect(calendarLayout("item:0190c6c4-6c2b-7d4e-8a1b-1234567890ab", a4Portrait)).toBeNull();
  });
});

describe("a day page's timeline", () => {
  const timeline = dayLayout("2026-12-02", a4Portrait).timeline;
  if (!timeline) throw new Error("A day page has a timeline.");

  it("runs from 07:00 at 144 points to 22:00 at 822, 45.2 points an hour", () => {
    expect(timeline.from).toBe(7 * 60);
    expect(timeline.to).toBe(22 * 60);
    expect(timeline.top).toBe(144);
    expect(timeline.bottom).toBeCloseTo(822);
    expect(heightOfTime(timeline, 8 * 60 + 30)).toBeCloseTo(211.8);
    expect(timeline.left).toBe(20);
    expect(timeline.box).toEqual({ x: 0, y: 128, width: 270, height: a4Portrait.height - 128 });
  });

  it("has each whole hour it shows at its height", () => {
    const hours = timeline.hours.map(({ time }) => time);

    expect(hours).toEqual(Array.from({ length: 16 }, (_, index) => timeOfDay((7 + index) * 60)));
    for (const { time, y } of timeline.hours) {
      expect(y).toBe(heightOfTime(timeline, Number(time.slice(0, 2)) * 60));
    }
  });

  it("turns a time into a height and back", () => {
    for (let minutes = timeline.from; minutes <= timeline.to; minutes += timelineStep) {
      expect(timeAtHeight(timeline, heightOfTime(timeline, minutes))).toBe(minutes);
    }
  });

  it("snaps a height to the nearest quarter of an hour", () => {
    const quarter = heightOfTime(timeline, 9 * 60 + 15) - heightOfTime(timeline, 9 * 60);
    const nine = heightOfTime(timeline, 9 * 60);

    expect(timeAtHeight(timeline, nine + quarter * 0.4)).toBe(9 * 60);
    expect(timeAtHeight(timeline, nine + quarter * 0.6)).toBe(9 * 60 + 15);
    expect(timeAtHeight(timeline, nine - quarter * 0.6)).toBe(8 * 60 + 45);
  });

  it("keeps times it doesn't show at its ends", () => {
    expect(heightOfTime(timeline, 4 * 60)).toBe(timeline.top);
    expect(heightOfTime(timeline, 23 * 60 + 30)).toBe(timeline.bottom);
    expect(timeAtHeight(timeline, timeline.box.y)).toBe(timeline.from);
    expect(timeAtHeight(timeline, a4Portrait.height)).toBe(timeline.to);
  });

  it("tells the head from the timeline by where a sticker's middle is", () => {
    const half = calendarStickerSize.height / 2;

    expect(inHead(timeline, 92)).toBe(true);
    expect(inHead(timeline, 128 - half - 1)).toBe(true);
    expect(inHead(timeline, 128 - half + 1)).toBe(false);
    expect(inHead(timeline, 144)).toBe(false);
  });
});
