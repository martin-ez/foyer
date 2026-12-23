import { afterEach, describe, expect, it } from "vitest";
import { calendarAt, firstOf, showCalendarAt } from "../../src/documents/household/calendar-at";

const today = "2026-12-22";

afterEach(() => calendarAt.set({ day: null, from: null }));

describe("the day the calendar is open at", () => {
  it("is another day, or today, which moves on with the days", () => {
    showCalendarAt("2027-01-05", today);
    expect(calendarAt.get()).toEqual({ day: "2027-01-05", from: null });

    showCalendarAt(today, today);
    expect(calendarAt.get()).toEqual({ day: null, from: null });
  });

  it("keeps the first of three days it showed", () => {
    showCalendarAt("2026-12-25", today, "2026-12-23");

    expect(calendarAt.get()).toEqual({ day: "2026-12-25", from: "2026-12-23" });
  });

  it("is in a month that goes by its first day", () => {
    expect(firstOf("2027-01-05")).toBe("2027-01-01");
  });
});
