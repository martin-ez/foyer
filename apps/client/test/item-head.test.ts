import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { ItemKind, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { headLine, longDay } from "../src/tasks/item-head";

const zone = process.env.TZ;
const locale = "en-GB";

beforeEach(() => {
  process.env.TZ = "America/Santo_Domingo";
});

afterEach(() => {
  process.env.TZ = zone;
});

function task(fields: { date?: string; time?: string; repeat?: string }) {
  return create(ItemSchema, {
    id: "task",
    kind: ItemKind.TASK,
    title: "Water the plants",
    date: fields.date ?? "",
    time: fields.time ?? "",
    repeat: fields.repeat ?? "",
    repeatFrom: fields.repeat ? RepeatFrom.SCHEDULE : RepeatFrom.UNSPECIFIED,
  });
}

function event(time: { on?: [string, string]; at?: [string, string] }) {
  return create(ItemSchema, {
    id: "event",
    kind: ItemKind.EVENT,
    title: "Dentist",
    startsOn: time.on?.[0] ?? "",
    endsOn: time.on?.[1] ?? "",
    ...(time.at
      ? {
          startsAt: timestampFromMs(Date.parse(time.at[0])),
          endsAt: timestampFromMs(Date.parse(time.at[1])),
        }
      : {}),
  });
}

describe("longDay", () => {
  it("says a day by its short weekday, its number and its month", () => {
    expect(longDay("2026-12-12", locale)).toBe("Sat 12 December");
  });
});

describe("headLine", () => {
  it("says a task has no date", () => {
    expect(headLine(task({}), locale)).toBe("No date · add details");
  });

  it("says a dated task's day, and any time when it has none", () => {
    expect(headLine(task({ date: "2026-12-12" }), locale)).toBe("Sat 12 December · any time");
  });

  it("says a task's day and time", () => {
    expect(headLine(task({ date: "2026-12-12", time: "09:30" }), locale)).toBe(
      "Sat 12 December · 9:30",
    );
  });

  it("says how often a repeating task repeats", () => {
    expect(headLine(task({ date: "2026-12-12", repeat: "FREQ=WEEKLY;INTERVAL=2" }), locale)).toBe(
      "Sat 12 December · any time · every 2 weeks",
    );
  });

  it("says an all-day event's day, or its first and last days", () => {
    expect(headLine(event({ on: ["2026-12-12", "2026-12-12"] }), locale)).toBe(
      "Sat 12 December · all day",
    );
    expect(headLine(event({ on: ["2026-12-12", "2026-12-14"] }), locale)).toBe(
      "Sat 12 December – Mon 14 December · all day",
    );
  });

  it("says a timed event's day and the times it starts and ends", () => {
    const at: [string, string] = ["2026-12-12T09:00:00-04:00", "2026-12-12T10:30:00-04:00"];

    expect(headLine(event({ at }), locale)).toBe("Sat 12 December · 9:00 – 10:30");
  });

  it("says both days of an event that runs past midnight", () => {
    const at: [string, string] = ["2026-12-12T22:00:00-04:00", "2026-12-13T01:00:00-04:00"];

    expect(headLine(event({ at }), locale)).toBe("Sat 12 December 22:00 – Sun 13 December 1:00");
  });

  it("says an event with no time has no date", () => {
    expect(headLine(event({}), locale)).toBe("No date");
  });
});
