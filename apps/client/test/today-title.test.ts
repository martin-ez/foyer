import { describe, expect, it } from "vitest";
import { todayTitle } from "../src/today/today-title";

const today = "2026-12-02";
const locale = "en-GB";

describe("todayTitle", () => {
  it("calls today Today, with nothing under it", () => {
    expect(todayTitle(today, today, locale)).toEqual({
      title: "Today",
      name: "today",
      when: "today",
    });
  });

  it("calls the days either side Yesterday and Tomorrow, over their dates", () => {
    expect(todayTitle("2026-12-03", today, locale)).toEqual({
      title: "Tomorrow",
      subtitle: "Thursday 3 December",
      name: "tomorrow",
      when: "tomorrow",
    });
    expect(todayTitle("2026-12-01", today, locale)).toEqual({
      title: "Yesterday",
      subtitle: "Tuesday 1 December",
      name: "yesterday",
      when: "yesterday",
    });
  });

  it("names any other day as the Calendar's day does", () => {
    expect(todayTitle("2026-12-11", today, locale)).toEqual({
      title: "Friday 11",
      subtitle: "December 2026",
      name: "Friday 11",
      when: "on Friday 11",
    });
    expect(todayTitle("2027-01-01", "2026-12-31", locale)).toEqual({
      title: "Tomorrow",
      subtitle: "Friday 1 January",
      name: "tomorrow",
      when: "tomorrow",
    });
  });
});
