import { describe, expect, it } from "vitest";
import { todayShows } from "../src/household/today-shows";

const [monday, tuesday] = ["2026-12-21", "2026-12-22"];

describe("what Today shows on a phone", () => {
  it("is its list until someone picks its hours, and again on the next day", () => {
    expect(todayShows.get(monday)).toBe("list");

    todayShows.set("hours", monday);
    expect(todayShows.get(monday)).toBe("hours");
    expect(todayShows.get(tuesday)).toBe("list");

    todayShows.set("list", monday);
    expect(todayShows.get(monday)).toBe("list");
  });
});
