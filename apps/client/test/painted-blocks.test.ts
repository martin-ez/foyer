import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  dayColumn,
  dayLayout,
  dayTimeline,
  heightOfTime,
  monthLayout,
  monthSquare,
  weekLayout,
  weekPageSize,
} from "@foyer/shared";
import { type OtherEvent, OtherEventSchema } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { describe, expect, it } from "vitest";
import { type PaintMeasures, paintedBlocks } from "../src/calendar/painted-blocks";
import { describeTime, momentInLocalDay } from "../src/page/calendar-date";

const measures: PaintMeasures = {
  inset: 4,
  padding: 3,
  title: 16,
  time: 14,
  fromDate: 64,
  fromSmallDate: 96,
};
const timeline = dayTimeline(a4Portrait);
const monday = "2026-12-14";
const tuesday = "2026-12-15";
const hours = (from: number, to: number) => `${describeTime(from)} – ${describeTime(to)}`;

let count = 0;

function timed(title: string, date: string, from: number, to: number, toDate = date): OtherEvent {
  count += 1;
  return create(OtherEventSchema, {
    id: `event-${count}`,
    calendarId: "work",
    title,
    startsAt: timestampFromMs(momentInLocalDay(date, from)),
    endsAt: timestampFromMs(momentInLocalDay(toDate, to)),
  });
}

function allDay(title: string, startsOn: string, endsOn = startsOn): OtherEvent {
  count += 1;
  return create(OtherEventSchema, {
    id: `event-${count}`,
    calendarId: "work",
    title,
    startsOn,
    endsOn,
  });
}

describe("shading a day's page", () => {
  const layout = dayLayout(monday, a4Portrait);

  it("shades an event down the day's column from its start to its end, its time under its title", () => {
    const [block] = paintedBlocks(layout, [timed("Standup", monday, 9 * 60, 10 * 60)], measures);

    expect(block?.box).toEqual({
      x: 4,
      y: heightOfTime(timeline, 9 * 60),
      width: dayColumn.width - 8,
      height: heightOfTime(timeline, 10 * 60) - heightOfTime(timeline, 9 * 60),
    });
    expect(block?.words).toEqual({ title: "Standup", time: hours(9 * 60, 10 * 60) });
  });

  it("shades the day's all-day events together, in a small line between its head and its timeline", () => {
    const roomy = { ...measures, padding: 6 };
    const blocks = paintedBlocks(
      layout,
      [allDay("Conference", "2026-12-13", tuesday), allDay("Bank holiday", monday)],
      roomy,
    );

    expect(blocks).toMatchObject([
      {
        key: `${monday} all day`,
        box: {
          x: 4,
          y: dayColumn.head,
          width: dayColumn.width - 8,
          height: timeline.top - dayColumn.head,
        },
        words: { lines: [{ time: "", title: "Bank holiday · Conference" }], more: 0 },
      },
    ]);
    const [strip] = blocks;
    expect((strip?.above ?? 0) + roomy.time).toBeLessThanOrEqual(strip?.box.height ?? 0);
  });

  it("shades a short event a title tall, without its time, and prints only the first of events that overlap", () => {
    const blocks = paintedBlocks(
      layout,
      [
        timed("Call", monday, 12 * 60, 12 * 60 + 5),
        timed("Review", monday, 15 * 60, 16 * 60),
        timed("Interview", monday, 15 * 60 + 5, 16 * 60),
      ],
      measures,
    );

    expect(blocks.map(({ box, words }) => [box.height, words])).toEqual([
      [measures.title + measures.padding, { title: "Call", time: null }],
      [
        heightOfTime(timeline, 16 * 60) - heightOfTime(timeline, 15 * 60),
        { title: "Review", time: hours(15 * 60, 16 * 60) },
      ],
      [heightOfTime(timeline, 16 * 60) - heightOfTime(timeline, 15 * 60 + 5), null],
    ]);
  });

  it("prints the time under the title only when the event is tall enough for both", () => {
    const blocks = paintedBlocks(
      layout,
      [timed("Catch-up", monday, 11 * 60, 11 * 60 + 30)],
      measures,
    );

    expect(blocks[0]?.box.height).toBeLessThan(measures.title + measures.time + measures.padding);
    expect(blocks[0]?.words).toEqual({ title: "Catch-up", time: null });
  });

  it("keeps an event that ends at midnight on its own day", () => {
    const blocks = paintedBlocks(
      layout,
      [timed("Late show", "2026-12-13", 21 * 60, 0, monday)],
      measures,
    );

    expect(blocks).toEqual([]);
  });

  it("shades nothing for events on other days, or without events", () => {
    expect(paintedBlocks(layout, [timed("Standup", tuesday, 9 * 60, 10 * 60)], measures)).toEqual(
      [],
    );
    expect(paintedBlocks(layout, [], measures)).toEqual([]);
  });
});

describe("shading a week's page", () => {
  const layout = weekLayout(monday, weekPageSize);

  it("shades each event in its day's column, and on each day it reaches into, with its whole time", () => {
    const blocks = paintedBlocks(
      layout,
      [timed("Night shift", monday, 20 * 60, 8 * 60, tuesday)],
      measures,
    );
    const tuesdayColumn = layout.days[1]?.box;

    expect(blocks.map(({ key }) => key.split(" ")[0])).toEqual([monday, tuesday]);
    expect(blocks[0]?.words).toEqual({ title: "Night shift", time: hours(20 * 60, 8 * 60) });
    expect(blocks[1]?.box.x).toBe((tuesdayColumn?.x ?? 0) + measures.inset);
    expect(blocks[1]?.box.y).toBe(timeline.top);
    expect(blocks[1]?.words).toEqual({ title: "Night shift", time: hours(20 * 60, 8 * 60) });
  });
});

describe("shading a month's page", () => {
  const layout = monthLayout("2026-12", { width: 0, height: 0 });
  const square = layout.days.find(({ date }) => date === monday)?.box;

  it("prints a day's events right of its date, all-day ones first", () => {
    const [block] = paintedBlocks(
      layout,
      [timed("Standup", monday, 9 * 60, 10 * 60), allDay("Bank holiday", monday)],
      measures,
    );

    expect(block?.box).toEqual({
      x: (square?.x ?? 0) + measures.fromDate,
      y: (square?.y ?? 0) + monthSquare.date.y,
      width: (square?.width ?? 0) - measures.fromDate - monthSquare.date.x,
      height: 2 * measures.time + measures.padding,
    });
    expect(block?.words).toEqual({
      lines: [
        { time: "", title: "Bank holiday" },
        { time: describeTime(9 * 60), title: "Standup" },
      ],
      more: 0,
    });
  });

  it("says how many more there are when they don't fit", () => {
    const [block] = paintedBlocks(
      layout,
      [
        timed("Standup", monday, 9 * 60, 10 * 60),
        timed("Lunch", monday, 12 * 60, 13 * 60),
        timed("Review", monday, 15 * 60, 16 * 60),
      ],
      measures,
    );

    expect(block?.words).toEqual({
      lines: [{ time: describeTime(9 * 60), title: "Standup" }],
      more: 2,
    });
  });

  it("fits its lines in the date's row, starting them nearer its top when they nearly fill it", () => {
    const roomy = { ...measures, padding: 6, time: 15 };
    const [block] = paintedBlocks(
      layout,
      [timed("Standup", monday, 9 * 60, 10 * 60), timed("Lunch", monday, 12 * 60, 13 * 60)],
      roomy,
    );

    expect(block?.box.height).toBe(monthSquare.date.height);
    expect((block?.above ?? 0) + 2 * roomy.time).toBeLessThanOrEqual(monthSquare.date.height);
  });

  it("shades without words on a month too small to print on, clear of its larger date", () => {
    const [block] = paintedBlocks(
      layout,
      [timed("Standup", monday, 9 * 60, 10 * 60)],
      measures,
      true,
    );

    expect(block?.words).toBeNull();
    expect(block?.box).toEqual({
      x: (square?.x ?? 0) + measures.fromSmallDate,
      y: (square?.y ?? 0) + monthSquare.date.y,
      width: (square?.width ?? 0) - measures.fromSmallDate - monthSquare.date.x,
      height: monthSquare.date.height,
    });
  });
});
