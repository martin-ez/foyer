import { describe, expect, it } from "vitest";
import { calendarTitle, dayTitle, showsToday, weekDays } from "../src/calendar/calendar-title";

const today = "2026-12-02";

describe("calendarTitle", () => {
  it("names a day by its weekday and number, over its month and year", () => {
    expect(calendarTitle({ span: "day", date: "2026-12-04" }, today, false, "en-GB")).toEqual({
      title: "Friday 4",
      subtitle: "December 2026",
    });
  });

  it("names a day the same way in a language that writes the number first", () => {
    expect(calendarTitle({ span: "day", date: "2026-12-04" }, today, true, "en-US")).toEqual({
      title: "Friday 4",
      subtitle: "December 2026",
    });
  });

  it.each([
    ["this week", "2026-12-06", "This week"],
    ["next week", "2026-12-07", "Next week"],
    ["last week", "2026-11-23", "Last week"],
  ])("names %s, over its days", (_, date, title) => {
    expect(calendarTitle({ span: "week", date }, today, false, "en-GB").title).toBe(title);
  });

  it("writes a week's days short on a phone and in full on a wide screen", () => {
    const week = { span: "week", date: today } as const;
    expect(calendarTitle(week, today, false, "en-GB").subtitle).toBe("30 Nov – 6 Dec");
    expect(calendarTitle(week, today, true, "en-GB").subtitle).toBe("30 November – 6 December");
  });

  it("names another week by its days, over its year", () => {
    expect(calendarTitle({ span: "week", date: "2026-12-16" }, today, false, "en-GB")).toEqual({
      title: "14 Dec – 20 Dec",
      subtitle: "2026",
    });
  });

  it("names a week across the new year by its days, over both years", () => {
    expect(
      calendarTitle({ span: "week", date: "2027-01-01" }, "2026-11-02", false, "en-GB"),
    ).toEqual({ title: "28 Dec – 3 Jan", subtitle: "2026 – 2027" });
  });

  it("gives this week's days their years when it crosses the new year", () => {
    expect(
      calendarTitle({ span: "week", date: "2027-01-01" }, "2026-12-30", false, "en-GB"),
    ).toEqual({ title: "This week", subtitle: "28 Dec 2026 – 3 Jan 2027" });
  });

  it("names a month, over its year", () => {
    expect(calendarTitle({ span: "month", date: "2027-02-14" }, today, false, "en-GB")).toEqual({
      title: "February",
      subtitle: "2027",
    });
  });
});

describe("weekDays", () => {
  it("writes the days of a day's week, from its Monday to its Sunday", () => {
    expect(weekDays("2026-12-04", false, false, "en-GB")).toBe("30 Nov – 6 Dec");
    expect(weekDays("2026-12-04", true, false, "en-GB")).toBe("30 November – 6 December");
    expect(weekDays("2026-12-31", false, true, "en-GB")).toBe("28 Dec 2026 – 3 Jan 2027");
  });
});

describe("showsToday", () => {
  it("is true on today's day, this week and this month", () => {
    expect(showsToday({ span: "day", date: today }, today)).toBe(true);
    expect(showsToday({ span: "week", date: "2026-12-06" }, today)).toBe(true);
    expect(showsToday({ span: "month", date: "2026-12-31" }, today)).toBe(true);
  });

  it("is false on any other day, week or month", () => {
    expect(showsToday({ span: "day", date: "2026-12-03" }, today)).toBe(false);
    expect(showsToday({ span: "week", date: "2026-12-07" }, today)).toBe(false);
    expect(showsToday({ span: "month", date: "2027-12-02" }, today)).toBe(false);
  });
});

describe("dayTitle", () => {
  it("names a day by its weekday and number, whichever its language writes first", () => {
    expect(dayTitle("2026-12-03", "en-GB")).toBe("Thursday 3");
    expect(dayTitle("2026-12-03", "en-US")).toBe("Thursday 3");
  });
});
