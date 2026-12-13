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
  line: 14,
  fromDate: 64,
  fromSmallDate: 96,
};
const timeline = dayTimeline(a4Portrait);
const monday = "2026-12-14";
const tuesday = "2026-12-15";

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

describe("painting on a day's page", () => {
  const layout = dayLayout(monday, a4Portrait);

  it("paints an event with times down the day's column, from its start to its end", () => {
    const [block] = paintedBlocks(layout, [timed("Standup", monday, 9 * 60, 10 * 60)], measures);

    expect(block?.box).toEqual({
      x: 4,
      y: heightOfTime(timeline, 9 * 60),
      width: dayColumn.width - 8,
      height: heightOfTime(timeline, 10 * 60) - heightOfTime(timeline, 9 * 60),
    });
    expect(block?.lines).toEqual([`${describeTime(9 * 60)} Standup`]);
  });

  it("paints the day's all-day events together, between its head and its timeline", () => {
    const blocks = paintedBlocks(
      layout,
      [allDay("Conference", "2026-12-13", tuesday), allDay("Bank holiday", monday)],
      measures,
    );

    expect(blocks).toEqual([
      {
        key: `${monday} all day`,
        box: {
          x: 4,
          y: dayColumn.head,
          width: dayColumn.width - 8,
          height: timeline.top - dayColumn.head,
        },
        lines: ["Bank holiday · Conference"],
      },
    ]);
  });

  it("paints a short event a line tall, and prints only the first of events that overlap", () => {
    const blocks = paintedBlocks(
      layout,
      [
        timed("Call", monday, 12 * 60, 12 * 60 + 5),
        timed("Review", monday, 15 * 60, 16 * 60),
        timed("Interview", monday, 15 * 60 + 5, 16 * 60),
      ],
      measures,
    );

    expect(blocks.map(({ box, lines }) => [box.height, lines])).toEqual([
      [measures.line + measures.padding, [`${describeTime(12 * 60)} Call`]],
      [
        heightOfTime(timeline, 16 * 60) - heightOfTime(timeline, 15 * 60),
        [`${describeTime(15 * 60)} Review`],
      ],
      [heightOfTime(timeline, 16 * 60) - heightOfTime(timeline, 15 * 60 + 5), []],
    ]);
  });

  it("keeps an event that ends at midnight on its own day", () => {
    const blocks = paintedBlocks(
      layout,
      [timed("Late show", "2026-12-13", 21 * 60, 0, monday)],
      measures,
    );

    expect(blocks).toEqual([]);
  });

  it("paints nothing for events on other days, or without events", () => {
    expect(paintedBlocks(layout, [timed("Standup", tuesday, 9 * 60, 10 * 60)], measures)).toEqual(
      [],
    );
    expect(paintedBlocks(layout, [], measures)).toEqual([]);
  });
});

describe("painting on a week's page", () => {
  const layout = weekLayout(monday, weekPageSize);

  it("paints each event in its day's column, and on each day it reaches into", () => {
    const blocks = paintedBlocks(
      layout,
      [timed("Night shift", monday, 20 * 60, 8 * 60, tuesday)],
      measures,
    );
    const tuesdayColumn = layout.days[1]?.box;

    expect(blocks.map(({ key }) => key.split(" ")[0])).toEqual([monday, tuesday]);
    expect(blocks[0]?.lines).toEqual([`${describeTime(20 * 60)} Night shift`]);
    expect(blocks[1]?.box.x).toBe((tuesdayColumn?.x ?? 0) + measures.inset);
    expect(blocks[1]?.box.y).toBe(timeline.top);
    expect(blocks[1]?.lines).toEqual(["Night shift"]);
  });
});

describe("painting on a month's page", () => {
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
      height: 2 * measures.line + measures.padding,
    });
    expect(block?.lines).toEqual(["Bank holiday", `${describeTime(9 * 60)} Standup`]);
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

    expect(block?.lines).toEqual([`${describeTime(9 * 60)} Standup`, "+2 more"]);
  });

  it("paints a wash alone on a month too small to print on, clear of its larger date", () => {
    const [block] = paintedBlocks(
      layout,
      [timed("Standup", monday, 9 * 60, 10 * 60)],
      measures,
      true,
    );

    expect(block?.lines).toEqual([]);
    expect(block?.box).toEqual({
      x: (square?.x ?? 0) + measures.fromSmallDate,
      y: (square?.y ?? 0) + monthSquare.date.y,
      width: (square?.width ?? 0) - measures.fromSmallDate - monthSquare.date.x,
      height: monthSquare.date.height,
    });
  });
});
