import {
  dayOf,
  hasTime,
  iconProblem,
  lastDayOf,
  limitTitle,
  movedTo,
  timeOf,
  titleLimit,
  titleProblem,
  type WhenValue,
  whenProblem,
} from "@foyer/shared/documents";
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

  it.each<[WhenValue, string]>([
    [at("2026-12-22"), "2026-12-22"],
    [at("2026-12-22T19:00", "2026-12-22T21:30"), "2026-12-22"],
    [at("2026-12-22", "2026-12-24"), "2026-12-24"],
    [at("2026-12-22T19:00", "2026-12-24T12:00"), "2026-12-24"],
    [at("2026-12-22", "2026-12-23T01:00"), "2026-12-23"],
    [at("2026-12-22T19:00", "2026-12-24T00:00"), "2026-12-23"],
    [at("2026-12-22T19:00", "2026-12-23T19:00"), "2026-12-22"],
    [at("2026-12-22T00:00", "2026-12-22T00:00"), "2026-12-22"],
  ])("lasts from %j to %s, on the day it starts when it only runs past midnight", (when, last) => {
    expect(lastDayOf(when)).toBe(last);
  });

  it("moves to another day at the same times, lasting as long", () => {
    const night = at("2026-12-31T22:00", "2027-01-01T02:00", "Europe/Madrid");

    expect(movedTo(night, "2027-02-28")).toEqual(
      at("2027-02-28T22:00", "2027-03-01T02:00", "Europe/Madrid"),
    );
    expect(movedTo(at("2026-12-22"), "2026-12-20")).toEqual(at("2026-12-20"));
  });
});
