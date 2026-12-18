import { formatRepeat } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import type { EventTimeDraft } from "../src/calendar/events";
import {
  captureDayOf,
  dotsForDay,
  dotsForMonth,
  eventEndingAt,
  eventEndingOn,
  eventOnDay,
  eventStartingAt,
  monthGrid,
  monthsOf,
  nextWholeHour,
  offerOf,
  openingMonth,
  ordinal,
  repeatOffers,
  repeatOnNewDay,
  repeatTitle,
  shortMonth,
  stepShown,
  weekdayLetters,
} from "../src/capture/when-picking";
import type { RepeatChoice } from "../src/tasks/repeats";

const rules = (choices: { choice: RepeatChoice }[]) =>
  choices.map(({ choice }) => (choice.rule ? formatRepeat(choice.rule) : null));

describe("monthGrid", () => {
  it("lays a month's days in its weeks, Monday first, with gaps for the days of other months", () => {
    const december = monthGrid("2026-12");

    expect(december).toHaveLength(5);
    expect(december[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(december[4]).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      null,
      null,
      null,
    ]);
    expect(december.flat().filter((day) => day !== null)).toHaveLength(31);
  });

  it("gives a month that starts on a Sunday six weeks", () => {
    expect(monthGrid("2026-11")).toHaveLength(6);
    expect(monthGrid("2026-11")[0]).toEqual([null, null, null, null, null, null, "2026-11-01"]);
  });
});

describe("monthsOf", () => {
  it("gives a year's twelve months in order", () => {
    expect(monthsOf(2027)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
      "2027-05",
      "2027-06",
      "2027-07",
      "2027-08",
      "2027-09",
      "2027-10",
      "2027-11",
      "2027-12",
    ]);
  });
});

describe("dotsForDay", () => {
  it("gives a dot for each thing on a day, up to three", () => {
    expect([0, 1, 2, 3, 7].map(dotsForDay)).toEqual([0, 1, 2, 3, 3]);
  });
});

describe("dotsForMonth", () => {
  it("gives one dot for a few things in a month, two for more than five, three for more than fifteen", () => {
    expect([0, 1, 5, 6, 15, 16, 80].map(dotsForMonth)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
});

describe("captureDayOf", () => {
  const today = "2026-12-10";

  it("starts a capture from the month on the day picked there, past or not", () => {
    expect(captureDayOf("month", "2026-12-24", today)).toBe("2026-12-24");
    expect(captureDayOf("month", "2026-12-02", today)).toBe("2026-12-02");
  });

  it("starts a capture from a week on its first day that isn't past, whichever day the view is on", () => {
    expect(captureDayOf("week", "2026-12-13", today)).toBe(today);
    expect(captureDayOf("week", "2026-12-16", today)).toBe("2026-12-14");
  });

  it("leaves a capture from a week that's all past undated", () => {
    expect(captureDayOf("week", "2026-12-01", today)).toBeNull();
  });
});

describe("openingMonth", () => {
  it("opens on the month of the day picked, or else on today's", () => {
    expect(openingMonth("2027-03-02", "2026-12-10")).toBe("2027-03");
    expect(openingMonth("", "2026-12-10")).toBe("2026-12");
  });
});

describe("stepShown", () => {
  it("steps a month by months, across years", () => {
    expect(stepShown("2026-12", 1)).toBe("2027-01");
    expect(stepShown("2026-01", -2)).toBe("2025-11");
  });

  it("steps a year by years", () => {
    expect(stepShown("2026", 1)).toBe("2027");
    expect(stepShown("2026", -3)).toBe("2023");
  });
});

describe("repeatOffers", () => {
  it("words each way to repeat from the day picked", () => {
    const offers = repeatOffers("2026-12-15", "en-GB");

    expect(offers.map(({ label }) => label)).toEqual([
      "Never",
      "Every day",
      "Every week on Tuesday",
      "Every month on the 15th",
      "Every year on 15 December",
    ]);
    expect(rules(offers)).toEqual([
      null,
      "FREQ=DAILY",
      "FREQ=WEEKLY;BYDAY=TU",
      "FREQ=MONTHLY;BYMONTHDAY=15",
      "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=15",
    ]);
    expect(offers.every(({ choice }) => choice.from === "schedule")).toBe(true);
  });
});

describe("ordinal", () => {
  it("gives a day of the month its English ending", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
      "31st",
    ]);
  });
});

describe("offerOf", () => {
  const offers = repeatOffers("2026-12-15");

  it("finds the offer a choice is", () => {
    expect(offerOf(offers, offers[2]?.choice ?? { rule: null, from: "schedule" })?.label).toMatch(
      /^Every week on/,
    );
    expect(offerOf(offers, { rule: null, from: "schedule" })?.label).toBe("Never");
  });

  it("finds none for a way of its own", () => {
    const everyOtherWeek: RepeatChoice = {
      rule: { frequency: "weekly", interval: 2, days: ["TU"] },
      from: "schedule",
    };
    const afterDone: RepeatChoice = {
      rule: { frequency: "daily", interval: 1 },
      from: "completion",
    };

    expect(offerOf(offers, everyOtherWeek)).toBeNull();
    expect(offerOf(offers, afterDone)).toBeNull();
  });
});

describe("repeatTitle", () => {
  it("says how often a task repeats in a word, or how many days, weeks, months or years apart", () => {
    expect(repeatTitle({ rule: null, from: "schedule" })).toBe("Repeat");
    expect(
      repeatTitle({ rule: { frequency: "weekly", interval: 1, days: ["TU"] }, from: "schedule" }),
    ).toBe("Weekly");
    expect(
      repeatTitle({ rule: { frequency: "monthly", interval: 1, on: null }, from: "schedule" }),
    ).toBe("Monthly");
    expect(repeatTitle({ rule: { frequency: "daily", interval: 3 }, from: "completion" })).toBe(
      "Every 3 days",
    );
  });
});

describe("repeatOnNewDay", () => {
  const weeklyOnTuesday = repeatOffers("2026-12-15")[2]?.choice as RepeatChoice;

  it("words an offered way again from a task's new day", () => {
    const moved = repeatOnNewDay(weeklyOnTuesday, "2026-12-15", "2026-12-17");

    expect(moved.rule && formatRepeat(moved.rule)).toBe("FREQ=WEEKLY;BYDAY=TH");
  });

  it("keeps a way made with Custom as it is", () => {
    const tuesdaysAndFridays: RepeatChoice = {
      rule: { frequency: "weekly", interval: 1, days: ["TU", "FR"] },
      from: "schedule",
    };

    expect(repeatOnNewDay(tuesdaysAndFridays, "2026-12-15", "2026-12-17")).toBe(tuesdaysAndFridays);
  });

  it("keeps a task that doesn't repeat, or had no day, as it is", () => {
    const never: RepeatChoice = { rule: null, from: "schedule" };

    expect(repeatOnNewDay(never, "2026-12-15", "2026-12-17")).toBe(never);
    expect(repeatOnNewDay(weeklyOnTuesday, "", "2026-12-17")).toBe(weeklyOnTuesday);
  });
});

describe("shortMonth", () => {
  it("names a month in short", () => {
    expect(shortMonth("2026-01", "en-GB")).toBe("Jan");
    expect(shortMonth("2026-12", "en-GB")).toBe("Dec");
  });
});

describe("weekdayLetters", () => {
  it("gives the weekdays' first letters, Monday first", () => {
    expect(weekdayLetters("en-GB")).toEqual(["M", "T", "W", "T", "F", "S", "S"]);
  });
});

describe("eventOnDay", () => {
  const draft: EventTimeDraft = {
    allDay: false,
    startsOn: "2026-12-12",
    endsOn: "2026-12-13",
    startTime: "22:00",
    endTime: "01:00",
  };

  it("moves an event to start on a day, its last day moving with it", () => {
    expect(eventOnDay(draft, "2026-12-31")).toEqual({
      ...draft,
      startsOn: "2026-12-31",
      endsOn: "2027-01-01",
    });
  });

  it("puts an event whose days don't say on the day alone", () => {
    expect(eventOnDay({ ...draft, endsOn: "" }, "2026-12-31")).toEqual({
      ...draft,
      startsOn: "2026-12-31",
      endsOn: "2026-12-31",
    });
  });
});

describe("eventStartingAt", () => {
  const draft: EventTimeDraft = {
    allDay: false,
    startsOn: "2026-12-12",
    endsOn: "2026-12-12",
    startTime: "19:00",
    endTime: "20:30",
  };

  it("moves an event's end with its start, so it lasts as long", () => {
    expect(eventStartingAt(draft, "09:15")).toEqual({
      ...draft,
      startTime: "09:15",
      endTime: "10:45",
    });
  });

  it("carries an end past midnight onto the next day", () => {
    expect(eventStartingAt(draft, "23:00")).toEqual({
      ...draft,
      startTime: "23:00",
      endsOn: "2026-12-13",
      endTime: "00:30",
    });
  });

  it("makes an event whose end didn't say an hour long", () => {
    expect(eventStartingAt({ ...draft, endTime: "" }, "18:00")).toEqual({
      ...draft,
      startTime: "18:00",
      endTime: "19:00",
    });
  });
});

describe("eventEndingAt", () => {
  const draft: EventTimeDraft = {
    allDay: false,
    startsOn: "2026-12-12",
    endsOn: "2026-12-13",
    startTime: "19:00",
    endTime: "01:00",
  };

  it("ends an event on its first day at a time after its start", () => {
    expect(eventEndingAt(draft, "21:30")).toEqual({
      ...draft,
      endsOn: "2026-12-12",
      endTime: "21:30",
    });
  });

  it("ends an event on the next day at a time that isn't after its start", () => {
    expect(eventEndingAt({ ...draft, endsOn: "2026-12-12" }, "00:30")).toEqual({
      ...draft,
      endsOn: "2026-12-13",
      endTime: "00:30",
    });
  });

  it("keeps the last day of an event that lasts more days", () => {
    const trip = { ...draft, endsOn: "2026-12-14", endTime: "18:00" };
    const intoTheNextDay = { ...draft, endsOn: "2026-12-13", endTime: "20:00" };

    expect(eventEndingAt(trip, "09:00")).toEqual({ ...trip, endTime: "09:00" });
    expect(eventEndingAt(intoTheNextDay, "17:00")).toEqual({
      ...intoTheNextDay,
      endTime: "17:00",
    });
  });
});

describe("eventEndingOn", () => {
  const draft: EventTimeDraft = {
    allDay: true,
    startsOn: "2026-12-12",
    endsOn: "2026-12-12",
    startTime: "09:00",
    endTime: "10:00",
  };

  it("ends an event on the day picked", () => {
    expect(eventEndingOn(draft, "2026-12-14")).toEqual({ ...draft, endsOn: "2026-12-14" });
  });

  it("never ends an event before its first day", () => {
    expect(eventEndingOn(draft, "2026-12-10")).toEqual(draft);
  });
});

describe("nextWholeHour", () => {
  it("gives the next whole hour by the device's clock, round past midnight", () => {
    expect(nextWholeHour(new Date(2026, 11, 10, 14, 20))).toBe("15:00");
    expect(nextWholeHour(new Date(2026, 11, 10, 14, 0))).toBe("15:00");
    expect(nextWholeHour(new Date(2026, 11, 10, 23, 40))).toBe("00:00");
  });
});
