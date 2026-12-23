import { describe, expect, it } from "vitest";
import {
  dayWords,
  isLate,
  lengthWords,
  longDayWords,
  monthWords,
  repeatWord,
  repeatWords,
  shortWhenWords,
  timeWords,
  whenWords,
} from "../../src/documents/household/date-words";

const clock = { today: "2026-12-21", timeZone: "Europe/Madrid" };
const at = (starts: string, ends = "", timeZone = "") => ({ starts, ends, timeZone });

describe("a day in words", () => {
  it.each([
    ["2026-12-21", "Today"],
    ["2026-12-22", "Tomorrow"],
    ["2026-12-20", "Sun 20 Dec"],
    ["2026-12-26", "Sat 26 Dec"],
    ["2027-01-02", "Sat 2 Jan"],
    ["2027-12-24", "Fri 24 Dec 2027"],
  ])("%s", (day, words) => {
    expect(dayWords(day, clock.today)).toBe(words);
  });

  it("says a whole day, and a month", () => {
    expect(longDayWords("2026-12-21")).toBe("Monday 21 December");
    expect(monthWords("2027-02-14")).toBe("February 2027");
  });
});

describe("when something is, in words", () => {
  it.each([
    [at("2026-12-21"), "Today", "Today", "Today"],
    [
      at("2026-12-26T11:00", "2026-12-26T12:30"),
      "Sat 26 Dec, 11:00",
      "Sat 26 Dec, 11:00 to 12:30",
      "26 Dec, 11:00",
    ],
    [
      at("2026-12-21T22:00", "2026-12-22T01:00"),
      "Today, 22:00",
      "Today, 22:00 to 1:00",
      "Today, 22:00",
    ],
    [
      at("2026-12-26", "2026-12-28"),
      "Sat 26 to Mon 28 Dec",
      "Sat 26 to Mon 28 Dec",
      "26 to 28 Dec",
    ],
    [at("2026-12-21", "2026-12-23"), "Today to Wed 23 Dec", "Today to Wed 23 Dec", "21 to 23 Dec"],
    [
      at("2026-12-30T09:00", "2027-01-02T18:30"),
      "Wed 30 Dec, 9:00 to Sat 2 Jan, 18:30",
      "Wed 30 Dec, 9:00 to Sat 2 Jan, 18:30",
      "30 Dec to 2 Jan",
    ],
    [
      at("2026-12-26T20:00", "", "Asia/Tokyo"),
      "Sat 26 Dec, 12:00",
      "Sat 26 Dec, 12:00",
      "26 Dec, 12:00",
    ],
  ])("%j", (when, listed, whole, short) => {
    expect(whenWords(when, clock)).toBe(listed);
    expect(whenWords(when, clock, true)).toBe(whole);
    expect(shortWhenWords(when, clock)).toBe(short);
  });

  it("is late once its last day is over", () => {
    expect(isLate(at("2026-12-20"), clock)).toBe(true);
    expect(isLate(at("2026-12-20", "2026-12-21"), clock)).toBe(false);
    expect(isLate(at("2026-12-21T08:00"), clock)).toBe(false);
  });
});

describe("times and lengths", () => {
  it("are as short as they can be", () => {
    expect(timeWords("09:05")).toBe("9:05");
    expect(timeWords("19:00")).toBe("19:00");
    expect([5, 60, 90].map(lengthWords)).toEqual(["5 min", "1 h", "1 h 30 min"]);
  });
});

describe("how something repeats, in words", () => {
  it.each([
    ["", "", "Never"],
    ["FREQ=DAILY", "every day", "Daily"],
    ["FREQ=WEEKLY;BYDAY=MO", "every Monday", "Mondays"],
    ["FREQ=WEEKLY;BYDAY=MO,TH", "every Monday and Thursday", "Weekly"],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=MO", "every 2 weeks", "2 weeks"],
    ["FREQ=MONTHLY;BYMONTHDAY=5", "every month", "Monthly"],
    ["FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=21", "every year", "Yearly"],
  ])("%s", (repeat, words, word) => {
    expect(repeatWords(repeat)).toBe(words);
    expect(repeatWord(repeat)).toBe(word);
  });
});
