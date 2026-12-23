import { describe, expect, it } from "vitest";
import {
  countWords,
  dayInSentence,
  dayInWeek,
  dayOfWords,
  dayTitle,
  dayWords,
  endWords,
  isLate,
  lengthWords,
  longDayWords,
  monthName,
  monthWords,
  movedAllWords,
  movedWords,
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

  it("fits in the middle of a sentence", () => {
    expect(dayInSentence("2026-12-21", clock.today)).toBe("today");
    expect(dayInSentence("2026-12-22", clock.today)).toBe("tomorrow");
    expect(dayInSentence("2027-01-01", clock.today)).toBe("Fri 1 Jan");
  });

  it("says a day among others near it", () => {
    expect(dayInWeek("2026-12-25")).toBe("Fri 25");
  });

  it("says a whole day, and a month", () => {
    expect(longDayWords("2026-12-21")).toBe("Monday 21 December");
    expect(monthWords("2027-02-14")).toBe("February 2027");
  });

  it("names the page of a day, and that of a month with its year when it's another", () => {
    expect(dayTitle("2026-12-23")).toBe("Wednesday 23");
    expect(monthName("2026-11-01", clock.today)).toEqual({ name: "November" });
    expect(monthName("2027-01-01", clock.today)).toEqual({ name: "January", beside: "2027" });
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

describe("which day of something it is", () => {
  const cabin = at("2027-01-02T09:00", "2027-01-05T18:00", "Europe/Madrid");

  it("says when it starts on the first, and when it ends on the last", () => {
    expect(dayOfWords(cabin, "2027-01-02", clock)).toBe("Day 1 of 4, from 9:00");
    expect(dayOfWords(cabin, "2027-01-03", clock)).toBe("Day 2 of 4");
    expect(dayOfWords(cabin, "2027-01-05", clock)).toBe("Day 4 of 4, until 18:00");
  });
});

describe("where something went", () => {
  it("says the day, and the time", () => {
    const swimming = at("2026-12-24T10:00", "2026-12-24T11:00", "Europe/Madrid");
    expect(movedWords(swimming, clock)).toBe("is on Thu 24 Dec, 10:00");
    expect(endWords(swimming, clock)).toBe("ends at 11:00");
    expect(movedWords(at("2026-12-22"), clock)).toBe("is tomorrow");
  });

  it("says the days of what lasts several", () => {
    expect(movedWords(at("2026-12-26", "2026-12-28"), clock)).toBe("is now Sat 26 to Mon 28 Dec");
  });

  it("says the days something is on once its last one changed", () => {
    expect(endWords(at("2026-12-26", "2026-12-28"), clock, true)).toBe(
      "is now Sat 26 to Mon 28 Dec",
    );
    expect(endWords(at("2026-12-26"), clock, true)).toBe("is now only on Sat 26 Dec");
  });

  it("says how it goes on once every date moved", () => {
    const thursday = at("2026-12-24T10:00", "", "Europe/Madrid");
    expect(movedAllWords(thursday, "FREQ=WEEKLY;BYDAY=TH", clock)).toBe(
      "is now every Thursday, 10:00",
    );
    expect(movedAllWords(thursday, "FREQ=MONTHLY", clock)).toBe(
      "is now every month, from Thu 24 Dec, 10:00",
    );
  });
});

describe("how many there are", () => {
  it.each([
    [0, ""],
    [1, "1 event"],
    [3, "3 events"],
  ])("%i", (count, words) => {
    expect(countWords(count, "event")).toBe(words);
  });
});
