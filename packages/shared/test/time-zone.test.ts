import { shownIn, writtenAs } from "@foyer/shared";
import { describe, expect, it } from "vitest";

const shown = (starts: string, ends: string, from: string, to: string) => {
  const there = shownIn({ starts, ends, timeZone: from }, to);
  expect(there.timeZone).toBe("");
  return [there.starts, there.ends];
};

describe("when something is, on a clock in a time zone", () => {
  it("stays as written unless its times are fixed in another one", () => {
    expect(shown("2026-12-22T19:00", "", "", "Asia/Tokyo")).toEqual(["2026-12-22T19:00", ""]);
    expect(shown("2026-12-22T19:00", "", "Asia/Tokyo", "Asia/Tokyo")).toEqual([
      "2026-12-22T19:00",
      "",
    ]);
  });

  it("changes its times, and its days when they fall on others there", () => {
    expect(
      shown("2026-12-22T09:00", "2026-12-22T10:30", "Europe/Madrid", "America/New_York"),
    ).toEqual(["2026-12-22T03:00", "2026-12-22T04:30"]);
    expect(shown("2026-12-31T20:00", "2026-12-31T21:00", "Europe/Madrid", "Asia/Tokyo")).toEqual([
      "2027-01-01T04:00",
      "2027-01-01T05:00",
    ]);
  });

  it("moves the days without a time that go with a fixed one", () => {
    expect(shown("2026-12-22", "2026-12-24T12:00", "Asia/Tokyo", "Europe/Madrid")).toEqual([
      "2026-12-21",
      "2026-12-24T04:00",
    ]);
    expect(shown("2026-12-22T20:00", "2026-12-23", "Asia/Tokyo", "America/New_York")).toEqual([
      "2026-12-22T06:00",
      "2026-12-23",
    ]);
  });

  it("follows each place's clock changes", () => {
    const lisbon = (day: string) => shown(`${day}T19:00`, "", "Europe/Lisbon", "America/New_York");
    expect(lisbon("2027-03-10")).toEqual(["2027-03-10T14:00", ""]);
    expect(lisbon("2027-03-17")).toEqual(["2027-03-17T15:00", ""]);
    expect(lisbon("2027-03-31")).toEqual(["2027-03-31T14:00", ""]);
  });

  it("puts a time the clock skips an hour later, and one it repeats at its first", () => {
    expect(shown("2027-03-28T02:30", "", "Europe/Madrid", "UTC")).toEqual(["2027-03-28T01:30", ""]);
    expect(shown("2027-10-31T02:30", "", "Europe/Madrid", "UTC")).toEqual(["2027-10-31T00:30", ""]);
  });
});

describe("when something is, once it's changed on a clock in a time zone", () => {
  const [madrid, newYork] = ["Europe/Madrid", "America/New_York"];
  const at = (starts: string, ends = "", timeZone = "") => ({ starts, ends, timeZone });

  it("stays as written, unless it was fixed in a time zone", () => {
    const dinner = at("2026-12-22T19:00", "2026-12-22T21:00");

    expect(writtenAs(null, dinner, madrid)).toEqual(dinner);
    expect(writtenAs(at("2026-12-24"), dinner, madrid)).toEqual(dinner);
    expect(writtenAs(at("2026-12-24T12:00"), dinner, madrid)).toEqual(dinner);
  });

  it("stays fixed in the time zone it was fixed in", () => {
    const meeting = at("2026-12-22T09:00", "2026-12-22T10:00", newYork);
    const later = at("2026-12-23T01:00", "2026-12-23T02:30");

    expect(writtenAs(meeting, later, madrid)).toEqual(
      at("2026-12-22T19:00", "2026-12-22T20:30", newYork),
    );
    expect(writtenAs(meeting, later, newYork)).toEqual({ ...later, timeZone: newYork });
  });

  it("has no time zone without a time", () => {
    const meeting = at("2026-12-22T09:00", "2026-12-22T10:00", newYork);

    expect(writtenAs(meeting, at("2026-12-23"), madrid)).toEqual(at("2026-12-23"));
  });

  it("is at the moment that was picked, whichever clocks have changed", () => {
    const meeting = at("2027-03-10T09:00", "", newYork);
    const picked = (day: string) => writtenAs(meeting, at(`${day}T15:00`), madrid).starts;

    expect(picked("2027-03-10")).toBe("2027-03-10T09:00");
    expect(picked("2027-03-17")).toBe("2027-03-17T10:00");
    expect(picked("2027-03-31")).toBe("2027-03-31T09:00");
  });
});
