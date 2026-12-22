import {
  formatRepeat,
  moveDates,
  parseRepeat,
  repeatCountLimit,
  repeatFromGoogle,
  repeatOn,
  type SeriesRule,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

function rule(text: string): SeriesRule {
  const parsed = parseRepeat(text);
  if (!parsed) throw new Error(`Foyer can't read ${text}`);
  return parsed;
}

describe("parseRepeat and formatRepeat", () => {
  it.each([
    "FREQ=DAILY;COUNT=10",
    "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261231",
    "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;COUNT=3;WKST=SU",
    "FREQ=MONTHLY;BYMONTHDAY=31",
    "FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1",
    "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;UNTIL=20281231",
    "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1",
    "FREQ=YEARLY",
  ])("reads %s, and writes it back the same way", (text) => {
    expect(formatRepeat(rule(text))).toBe(text);
  });

  it("describes a rule's end, its weeks and a shorter month's last day", () => {
    expect(rule("FREQ=DAILY;UNTIL=20261231")).toEqual({
      frequency: "daily",
      interval: 1,
      until: "2026-12-31",
    });
    expect(rule("WKST=SU;COUNT=4;FREQ=WEEKLY;INTERVAL=2")).toEqual({
      frequency: "weekly",
      interval: 2,
      days: [],
      count: 4,
      weekStart: "SU",
    });
    expect(rule("FREQ=MONTHLY;BYSETPOS=-1;BYMONTHDAY=28,29,30")).toEqual({
      frequency: "monthly",
      interval: 1,
      on: { day: 30 },
      orLastDay: true,
    });
  });

  it("writes the same rule one way, however it was written", () => {
    expect(formatRepeat(rule("FREQ=WEEKLY;WKST=SU;BYDAY=TU"))).toBe("FREQ=WEEKLY;BYDAY=TU");
    expect(formatRepeat(rule("FREQ=WEEKLY;INTERVAL=2;WKST=MO"))).toBe("FREQ=WEEKLY;INTERVAL=2");
    expect(formatRepeat(rule("FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1"))).toBe("FREQ=MONTHLY;BYDAY=-1FR");
  });

  it.each([
    "FREQ=DAILY;COUNT=0",
    `FREQ=DAILY;COUNT=${repeatCountLimit + 1}`,
    "FREQ=DAILY;COUNT=2;UNTIL=20261231",
    "FREQ=DAILY;UNTIL=20260230",
    "FREQ=DAILY;UNTIL=2026-12-31",
    "FREQ=DAILY;UNTIL=20261231T225959Z",
    "FREQ=WEEKLY;WKST=XX",
    "FREQ=MONTHLY;BYMONTHDAY=28,30;BYSETPOS=-1",
    "FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=1",
    "FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=-1",
    "FREQ=WEEKLY;BYDAY=TU;BYSETPOS=1",
    "FREQ=HOURLY",
  ])("refuses %s", (text) => {
    expect(parseRepeat(text)).toBe(null);
  });
});

describe("the rules Foyer makes from a date", () => {
  it.each([
    ["daily", "2026-12-22", "FREQ=DAILY"],
    ["weekly", "2026-12-22", "FREQ=WEEKLY;BYDAY=TU"],
    ["monthly", "2026-12-22", "FREQ=MONTHLY;BYMONTHDAY=22"],
    ["monthly", "2026-12-30", "FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1"],
    ["yearly", "2026-12-31", "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=31"],
    ["yearly", "2028-02-29", "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1"],
  ] as const)("repeats %s from %s by %s", (frequency, date, text) => {
    expect(formatRepeat(repeatOn(frequency, date))).toBe(text);
  });

  it("can come less often", () => {
    expect(formatRepeat(repeatOn("monthly", "2026-12-22", 3))).toBe(
      "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=22",
    );
  });
});

describe("moving every date a rule falls on", () => {
  const move = (text: string, start: string, from: string, to: string) => {
    const moved = moveDates(rule(text), start, from, to);
    return [formatRepeat(moved.rule), moved.start];
  };

  it.each([
    ["FREQ=DAILY;INTERVAL=3", "2026-12-01", "2026-12-22", "2026-12-21"],
    ["FREQ=WEEKLY;BYDAY=TU;COUNT=9", "2026-12-01", "2026-12-22", "2026-12-24"],
  ])("moves %s by as many days", (text, start, from, to) => {
    const [, moved] = move(text, start, from, to);
    expect(moved).toBe(to < from ? "2026-11-30" : "2026-12-03");
  });

  it("moves each weekday of a weekly rule, across the end of a week too", () => {
    expect(
      move("FREQ=WEEKLY;BYDAY=TU,TH;COUNT=9", "2026-12-01", "2026-12-22", "2026-12-23"),
    ).toEqual(["FREQ=WEEKLY;BYDAY=WE,FR;COUNT=9", "2026-12-02"]);
    expect(
      move("FREQ=WEEKLY;INTERVAL=2;BYDAY=SA,SU", "2026-12-05", "2026-12-05", "2026-12-06"),
    ).toEqual(["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=TU", "2026-12-06"]);
  });

  it("puts a monthly rule on the new day, keeping its first month", () => {
    expect(move("FREQ=MONTHLY;BYMONTHDAY=21", "2026-10-21", "2026-12-21", "2026-12-23")).toEqual([
      "FREQ=MONTHLY;BYMONTHDAY=23",
      "2026-10-23",
    ]);
    expect(
      move(
        "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1",
        "2027-01-31",
        "2027-02-28",
        "2027-02-26",
      ),
    ).toEqual(["FREQ=MONTHLY;BYMONTHDAY=26", "2027-01-26"]);
    expect(move("FREQ=MONTHLY;BYMONTHDAY=21", "2026-10-21", "2026-12-21", "2026-12-31")).toEqual([
      "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1",
      "2026-10-31",
    ]);
  });

  it("moves only the day that moved of a rule on two days of the month", () => {
    const twice = "FREQ=MONTHLY;BYMONTHDAY=1,15";
    expect(move(twice, "2026-12-01", "2026-12-15", "2026-12-17")).toEqual([
      "FREQ=MONTHLY;BYMONTHDAY=1,17",
      "2026-12-01",
    ]);
    expect(move(twice, "2026-12-01", "2026-12-15", "2027-01-01")).toEqual([
      "FREQ=MONTHLY;BYMONTHDAY=1",
      "2026-12-01",
    ]);
    expect(move("FREQ=MONTHLY;BYMONTHDAY=15,-1", "2026-12-15", "2026-12-31", "2026-12-20")).toEqual(
      ["FREQ=MONTHLY;BYMONTHDAY=15,20", "2026-12-15"],
    );
  });

  it("keeps a rule on a weekday's place in the month", () => {
    expect(move("FREQ=MONTHLY;BYDAY=2TU", "2026-11-10", "2026-12-08", "2026-12-16")).toEqual([
      "FREQ=MONTHLY;BYDAY=3WE",
      "2026-11-18",
    ]);
    expect(move("FREQ=MONTHLY;BYDAY=-1FR", "2026-12-25", "2026-12-25", "2026-12-28")).toEqual([
      "FREQ=MONTHLY;BYDAY=-1MO",
      "2026-12-28",
    ]);
  });

  it("puts a yearly rule on the new day of the year", () => {
    expect(move("FREQ=YEARLY", "2024-12-22", "2026-12-22", "2027-01-02")).toEqual([
      "FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=2",
      "2025-01-02",
    ]);
  });

  it("leaves a rule alone when the day stays", () => {
    expect(move("FREQ=MONTHLY;BYMONTHDAY=31", "2026-12-31", "2027-01-31", "2027-01-31")).toEqual([
      "FREQ=MONTHLY;BYMONTHDAY=31",
      "2026-12-31",
    ]);
  });
});

describe("a rule as Google Calendar writes it", () => {
  const evening = { starts: "2026-12-01T19:00", ends: "", timeZone: "Europe/Madrid" };
  const allDay = { starts: "2026-12-01", ends: "", timeZone: "" };

  it.each([
    ["RRULE:FREQ=WEEKLY;WKST=SU;BYDAY=TU", "FREQ=WEEKLY;BYDAY=TU"],
    ["RRULE:FREQ=WEEKLY;WKST=MO;COUNT=13;BYDAY=TH,TU", "FREQ=WEEKLY;BYDAY=TU,TH;COUNT=13"],
    ["RRULE:FREQ=MONTHLY;BYMONTHDAY=31", "FREQ=MONTHLY;BYMONTHDAY=31"],
    ["RRULE:FREQ=MONTHLY;BYDAY=-1FR", "FREQ=MONTHLY;BYDAY=-1FR"],
    ["RRULE:FREQ=YEARLY;UNTIL=20301231", "FREQ=YEARLY;UNTIL=20301231"],
  ])("reads %s as %s", (text, stored) => {
    expect(repeatFromGoogle(text, allDay)).toBe(stored);
  });

  it.each([
    ["20261231T225959Z", evening, "20261231"],
    ["20261231T180000Z", evening, "20261231"],
    ["20261231T175959Z", evening, "20261230"],
    ["20270101T030000Z", { ...evening, timeZone: "America/New_York" }, "20261231"],
    ["20260701T170000Z", evening, "20260701"],
    ["20261231T185959", evening, "20261230"],
    ["20261231T000000Z", allDay, "20261231"],
  ])("reads an end at %s as the last day it falls on", (until, when, last) => {
    expect(repeatFromGoogle(`RRULE:FREQ=DAILY;UNTIL=${until}`, when)).toBe(
      `FREQ=DAILY;UNTIL=${last}`,
    );
  });

  it.each(["RRULE:FREQ=HOURLY", "RRULE:FREQ=DAILY;UNTIL=20261331T000000Z", "EXDATE:20261224"])(
    "gives nothing for %s",
    (text) => {
      expect(repeatFromGoogle(text, evening)).toBe(null);
    },
  );
});
