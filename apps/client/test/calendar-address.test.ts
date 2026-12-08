import { describe, expect, it } from "vitest";
import {
  calendarParams,
  calendarPlaceFrom,
  calendarPlaceOf,
  onToday,
  sameParams,
} from "../src/calendar/calendar-address";

describe("calendarParams and calendarPlaceFrom", () => {
  it("say nothing for today's day, so `/calendar` alone opens it", () => {
    expect(calendarParams(onToday)).toEqual({ span: undefined, date: undefined });
    expect(calendarPlaceFrom({})).toEqual(onToday);
  });

  it("write a week, a month and another day, and read them back", () => {
    const places = [
      { span: "week", date: "2026-11-30" },
      { span: "month", date: "2027-01-15" },
      { span: "day", date: "2026-12-24" },
      { span: "week", date: null },
    ] as const;

    expect(places.map(calendarParams)).toEqual([
      { span: "week", date: "2026-11-30" },
      { span: "month", date: "2027-01-15" },
      { span: undefined, date: "2026-12-24" },
      { span: "week", date: undefined },
    ]);
    for (const place of places) {
      expect(calendarPlaceFrom(calendarParams(place))).toEqual(place);
    }
  });

  it("reads a span or a date it doesn't know as a day and today", () => {
    expect(calendarPlaceFrom({ span: "year", date: "2026-02-30" })).toEqual(onToday);
    expect(calendarPlaceFrom({ span: "week", date: "next tuesday" })).toEqual({
      span: "week",
      date: null,
    });
    expect(calendarPlaceFrom({ date: "2026-13-01" })).toEqual(onToday);
  });

  it("reads the first of a parameter given twice", () => {
    expect(
      calendarPlaceFrom({ span: ["month", "week"], date: ["2026-12-01", "2026-12-08"] }),
    ).toEqual({ span: "month", date: "2026-12-01" });
  });
});

describe("calendarPlaceOf", () => {
  it("follows the clock on today, and stays on any other day", () => {
    expect(calendarPlaceOf({ span: "week", date: "2026-12-08" }, "2026-12-08")).toEqual({
      span: "week",
      date: null,
    });
    expect(calendarPlaceOf({ span: "day", date: "2026-12-09" }, "2026-12-08")).toEqual({
      span: "day",
      date: "2026-12-09",
    });
  });
});

describe("sameParams", () => {
  it("counts a parameter left out the same as one that's undefined", () => {
    expect(sameParams({}, { span: undefined, date: undefined })).toBe(true);
    expect(sameParams({ span: "week" }, { span: "week", date: undefined })).toBe(true);
    expect(sameParams({ span: "week" }, { span: "month" })).toBe(false);
    expect(sameParams({ date: "2026-12-09" }, {})).toBe(false);
  });
});
