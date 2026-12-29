import type { DatedItem } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { lanesIn, lanesOver, namesThatFit, weeksOf } from "../src/calendar/month-layout";

const lasting = (id: string, first: string, last: string) =>
  ({ item: { id }, first, last }) as DatedItem;

const week = weeksOf("2026-12-01")[3] ?? [];

describe("the weeks of a month", () => {
  it("start on Monday, filled with the days of the months around it", () => {
    const weeks = weeksOf("2026-12-01");

    expect(weeks.map((days) => days.length)).toEqual([7, 7, 7, 7, 7]);
    expect(weeks[0]?.[0]).toBe("2026-11-30");
    expect(weeks[4]?.[6]).toBe("2027-01-03");
  });

  it("are as many as the month needs", () => {
    expect(weeksOf("2027-02-01")).toHaveLength(4);
    expect(weeksOf("2027-05-01")).toHaveLength(6);
    expect(weeksOf("2027-02-01")[0]?.[0]).toBe("2027-02-01");
  });
});

describe("the bars of a week", () => {
  const bars = (...dates: DatedItem[]) =>
    lanesIn(week, dates).map(({ date, from, to, lane }) => [date.item.id, from, to, lane]);

  it("are where their days are, in the first lane that's free", () => {
    expect(
      bars(
        lasting("later", "2026-12-26", "2026-12-27"),
        lasting("trip", "2026-12-21", "2026-12-23"),
        lasting("visit", "2026-12-23", "2026-12-25"),
      ),
    ).toEqual([
      ["trip", 0, 2, 0],
      ["visit", 2, 4, 1],
      ["later", 5, 6, 0],
    ]);
  });

  it("put the longest of those that start together on top", () => {
    expect(
      bars(lasting("a", "2026-12-22", "2026-12-23"), lasting("b", "2026-12-22", "2026-12-26")).map(
        ([id]) => id,
      ),
    ).toEqual(["b", "a"]);
  });

  it("give those in sight the first lanes when only some of the days are", () => {
    const dates = [
      lasting("trip", "2026-12-21", "2026-12-23"),
      lasting("visit", "2026-12-23", "2026-12-26"),
    ];
    const lanes = lanesIn(week, dates, ["2026-12-24", "2026-12-25", "2026-12-26"]);

    expect(lanes.map(({ date, lane }) => [date.item.id, lane])).toEqual([
      ["trip", 1],
      ["visit", 0],
    ]);
  });

  it("keep the order they're given in when they're on the same days", () => {
    const [first, last] = ["2026-12-22", "2026-12-23"];

    expect(bars(lasting("b", first, last), lasting("a", first, last)).map(([id]) => id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("stop at the week's edges, and say where they go on", () => {
    const [bar] = lanesIn(week, [lasting("closed", "2026-12-19", "2027-01-02")]);

    expect(bar).toMatchObject({ from: 0, to: 6, goesOn: { before: true, after: true } });
    expect(bars(lasting("before", "2026-12-14", "2026-12-20"))).toEqual([]);
  });

  it("are over the days of fewer than a week when it shows fewer", () => {
    const three = ["2026-12-22", "2026-12-23", "2026-12-24"];

    expect(lanesIn(three, [lasting("trip", "2026-12-21", "2026-12-23")])).toMatchObject([
      { from: 0, to: 1, goesOn: { before: true, after: false } },
    ]);
  });

  it("take room only on the days they reach over", () => {
    const lanes = lanesIn(week, [
      lasting("trip", "2026-12-21", "2026-12-23"),
      lasting("visit", "2026-12-23", "2026-12-25"),
    ]);

    expect(week.map((_, day) => lanesOver(day, lanes))).toEqual([1, 1, 2, 2, 2, 0, 0]);
  });
});

describe("the names in a day", () => {
  it("all show when they fit, and leave a line for how many more there are when they don't", () => {
    expect(namesThatFit(3, 3)).toBe(3);
    expect(namesThatFit(5, 3)).toBe(2);
    expect(namesThatFit(2, 0)).toBe(0);
  });
});
