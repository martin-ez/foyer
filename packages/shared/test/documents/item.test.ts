import {
  dayOf,
  hasTime,
  iconProblem,
  limitTitle,
  movedTo,
  nextWhen,
  occurrenceOf,
  repeatProblem,
  timeOf,
  titleLimit,
  titleProblem,
  type WhenValue,
  whenProblem,
} from "@foyer/shared/documents";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const at = (starts: string, ends = "", timeZone = ""): WhenValue => ({ starts, ends, timeZone });

describe("an item's title and icon", () => {
  it("has a title of up to 500 characters, or none", () => {
    expect(titleProblem("")).toBe(null);
    expect(titleProblem("🪴".repeat(titleLimit))).toBe(null);
    expect(titleProblem("a".repeat(titleLimit + 1))).toBe(
      "A title can't be longer than 500 characters.",
    );
    expect(limitTitle("🪴".repeat(titleLimit + 1))).toBe("🪴".repeat(titleLimit));
  });

  it("has an icon by its name, or none", () => {
    for (const icon of ["", "bin", "calendar-2"]) expect(iconProblem(icon)).toBe(null);
    for (const icon of ["Bin", "bin.svg", "a".repeat(41)]) {
      expect(iconProblem(icon)).toBe(
        "An icon's name is made of lowercase letters, digits and hyphens.",
      );
    }
  });
});

describe("when an item is", () => {
  it.each([
    at("2026-12-22"),
    at("2026-12-22", "2026-12-24"),
    at("2026-12-22T19:00"),
    at("2026-12-22T19:00", "2026-12-22T21:30"),
    at("2026-12-22T19:00", "2026-12-23"),
    at("2026-12-22T19:00", "2026-12-23T01:00", "Europe/Madrid"),
    at("2026-12-22", "2026-12-23T01:00", "UTC"),
  ])("can be %j", (when) => {
    expect(whenProblem(when)).toBe(null);
  });

  it.each<[WhenValue, RegExp]>([
    [at(""), /A date is a day/],
    [at("2026-02-30"), /A date is a day/],
    [at("2026-12-22T25:00"), /A date is a day/],
    [at("2026-12-22 19:00"), /A date is a day/],
    [at("2026-12-22", "soon"), /A date is a day/],
    [at("2026-12-22", "2026-12-22"), /has no last day/],
    [at("2026-12-22", "2026-12-21"), /can't end before/],
    [at("2026-12-22T19:00", "2026-12-22T18:00"), /can't end before/],
    [at("2026-12-22", "", "UTC"), /Only something with a time/],
    [at("2026-12-22T19:00", "", "Mars/Olympus"), /no such time zone/],
    [at("2026-12-22T19:00", "", "+01:00"), /no such time zone/],
  ])("can't be %j", (when, problem) => {
    expect(whenProblem(when)).toMatch(problem);
  });

  it("has a day, and a time or not", () => {
    expect(dayOf("2026-12-22T19:00")).toBe("2026-12-22");
    expect(timeOf("2026-12-22T19:00")).toBe("19:00");
    expect(timeOf("2026-12-22")).toBe("");
    expect(hasTime(at("2026-12-22", "2026-12-24"))).toBe(false);
    expect(hasTime(at("2026-12-22T19:00"))).toBe(true);
  });

  it("moves to another day at the same times, lasting as long", () => {
    const night = at("2026-12-31T22:00", "2027-01-01T02:00", "Europe/Madrid");

    expect(movedTo(night, "2027-02-28")).toEqual(
      at("2027-02-28T22:00", "2027-03-01T02:00", "Europe/Madrid"),
    );
    expect(movedTo(at("2026-12-22"), "2026-12-20")).toEqual(at("2026-12-20"));
  });
});

describe("an item that repeats", () => {
  const { SCHEDULE, TICK, UNSPECIFIED } = RepeatFrom;

  it("needs a date, a rule Foyer counts, and where the next date comes from", () => {
    const when = at("2026-12-22");
    expect(repeatProblem("", UNSPECIFIED, null)).toBe(null);
    expect(repeatProblem("FREQ=DAILY", SCHEDULE, when)).toBe(null);
    expect(repeatProblem("FREQ=DAILY", TICK, when)).toBe(null);
    expect(repeatProblem("FREQ=DAILY", SCHEDULE, null)).toBe("Something needs a date to repeat.");
    expect(repeatProblem("FREQ=HOURLY", SCHEDULE, when)).toBe(
      "Foyer can't repeat something by this rule.",
    );
    expect(repeatProblem("FREQ=DAILY", UNSPECIFIED, when)).toBe(
      "A rule must say where the next date comes from.",
    );
  });

  it("goes to its next date once it's ticked, by its schedule or from the tick", () => {
    const weekly = { when: at("2026-12-01T09:00"), repeat: "FREQ=WEEKLY" };

    expect(nextWhen({ ...weekly, repeatFrom: SCHEDULE }, "2026-12-10")).toEqual(
      at("2026-12-15T09:00"),
    );
    expect(nextWhen({ ...weekly, repeatFrom: TICK }, "2026-12-10")).toEqual(at("2026-12-17T09:00"));
    expect(nextWhen({ ...weekly, repeat: "FREQ=HOURLY", repeatFrom: TICK }, "2026-12-10")).toBe(
      null,
    );
  });

  it("gives the occurrence for a tick on it, or on anything inside it", () => {
    const inner = { repeat: "" };
    const outer = { repeat: "FREQ=DAILY", when: { starts: "2026-12-22T09:00" } };

    expect(occurrenceOf([outer])).toBe("2026-12-22");
    expect(occurrenceOf([inner, outer])).toBe("2026-12-22");
    expect(occurrenceOf([inner, { repeat: "", when: { starts: "2026-12-22" } }])).toBe("");
  });
});
