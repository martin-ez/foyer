import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { ItemKind, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rowDetails, shortDay } from "../src/tasks/row-details";

const zone = process.env.TZ;
const today = "2026-12-02";
const locale = "en-GB";

beforeEach(() => {
  process.env.TZ = "Europe/London";
});

afterEach(() => {
  process.env.TZ = zone;
});

function task(fields: { date?: string; time?: string; repeat?: string }) {
  return create(ItemSchema, {
    id: "a",
    kind: ItemKind.TASK,
    title: "Bins out",
    ...fields,
    repeatFrom: fields.repeat ? RepeatFrom.COMPLETION : RepeatFrom.UNSPECIFIED,
  });
}

function event(time: { on?: [string, string]; at?: [string, string] }) {
  return create(ItemSchema, {
    id: "e",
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

const said = (item: ReturnType<typeof task>, day?: string) =>
  rowDetails(item, { today, day, locale });

describe("rowDetails", () => {
  it("says a task's date, its time and how often it repeats", () => {
    expect(said(task({ date: "2026-12-04" }))).toEqual([{ text: "Fri 4 Dec" }]);
    expect(said(task({ date: "2026-12-05", repeat: "FREQ=DAILY;INTERVAL=3" }))).toEqual([
      { text: "Sat 5 Dec" },
      { text: "every 3 days" },
    ]);
    expect(said(task({ date: "2026-12-04", time: "19:00" }))).toEqual([
      { text: "Fri 4 Dec" },
      { text: "19:00" },
    ]);
  });

  it("says nothing for a task without a date, or for a note", () => {
    expect(said(task({}))).toEqual([]);
    expect(said(create(ItemSchema, { kind: ItemKind.NOTE, title: "Ideas" }))).toEqual([]);
  });

  it("says Today for a task dated today, which Today itself leaves out", () => {
    expect(said(task({ date: today }))).toEqual([{ text: "Today" }]);
    expect(said(task({ date: today }), today)).toEqual([]);
    expect(said(task({ date: today, time: "19:00" }), today)).toEqual([{ text: "19:00" }]);
  });

  it("leaves out the date of the day a list is of, whichever day it is", () => {
    expect(said(task({ date: "2026-12-03", time: "10:00" }), "2026-12-03")).toEqual([
      { text: "10:00" },
    ]);
    expect(said(task({ date: "2026-11-30", time: "09:00" }), "2026-11-30")).toEqual([
      { text: "9:00" },
    ]);
    expect(said(task({ date: today }), "2026-12-03")).toEqual([{ text: "Today" }]);
  });

  it("says since when a task is overdue, as overdue, without its time", () => {
    expect(said(task({ date: "2026-11-30", time: "09:00" }), today)).toEqual([
      { text: "since Mon 30 Nov", overdue: true },
    ]);
  });

  it("says an event's day and times, or that it's all day", () => {
    expect(said(event({ at: ["2026-12-09T16:30:00Z", "2026-12-09T17:30:00Z"] }))).toEqual([
      { text: "Wed 9 Dec" },
      { text: "16:30 – 17:30" },
    ]);
    expect(said(event({ at: ["2026-12-02T16:30:00Z", "2026-12-02T17:30:00Z"] }))).toEqual([
      { text: "Today" },
      { text: "16:30 – 17:30" },
    ]);
    expect(said(event({ at: ["2026-12-02T16:30:00Z", "2026-12-02T17:30:00Z"] }), today)).toEqual([
      { text: "16:30 – 17:30" },
    ]);
    expect(
      said(event({ at: ["2026-12-09T16:30:00Z", "2026-12-09T17:30:00Z"] }), "2026-12-09"),
    ).toEqual([{ text: "16:30 – 17:30" }]);
    expect(said(event({ on: ["2026-12-07", "2026-12-09"] }))).toEqual([
      { text: "All day" },
      { text: "7 Dec – 9 Dec" },
    ]);
    expect(said(event({ on: [today, today] }), today)).toEqual([{ text: "All day" }]);
    expect(said(event({ on: ["2026-12-07", "2026-12-07"] }))).toEqual([
      { text: "All day" },
      { text: "Mon 7 Dec" },
    ]);
  });

  it("says a bill paid by hand is paid by hand, after its date or since when it's overdue", () => {
    const bill = (date: string) =>
      create(ItemSchema, {
        kind: ItemKind.BUDGET,
        title: "Rent",
        date,
        repeat: "FREQ=MONTHLY",
        repeatFrom: RepeatFrom.SCHEDULE,
        paidByHand: true,
      });

    expect(said(bill(today), today)).toEqual([{ text: "by hand" }]);
    expect(said(bill("2026-12-04"))).toEqual([{ text: "Fri 4 Dec" }, { text: "by hand" }]);
    expect(said(bill("2026-11-30"), today)).toEqual([
      { text: "since Mon 30 Nov", overdue: true },
      { text: "by hand" },
    ]);
  });

  it("says both days of an event with times over two days", () => {
    expect(said(event({ at: ["2026-12-09T22:00:00Z", "2026-12-10T06:00:00Z"] }))).toEqual([
      { text: "Wed 9 Dec 22:00 – Thu 10 Dec 6:00" },
    ]);
  });
});

describe("shortDay", () => {
  it("says a day by its weekday, number and month, in the language asked", () => {
    expect(shortDay("2026-12-04", "en-GB")).toBe("Fri 4 Dec");
    expect(shortDay("2026-12-04", "en-US")).toBe("Fri, Dec 4");
  });
});
