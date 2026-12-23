import type { DatedItem } from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";
import {
  blocksOf,
  firstHourOf,
  heldLength,
  heldStart,
  startAt,
  togetherIn,
} from "../../src/documents/calendar/day-layout";

const day = "2026-12-23";
const lasting = (id: string, from: string, until: string) => {
  const shown = { starts: `${day}T${from}`, ends: until && `${day}T${until}`, timeZone: "" };
  return { item: { id }, shown } as DatedItem;
};
const placed = (...dates: DatedItem[]) =>
  blocksOf(dates).map(({ date, column, columns }) => [date.item.id, column, columns]);

describe("the blocks of a day", () => {
  it("say when each starts and how long it lasts", () => {
    const [sofa] = blocksOf([lasting("sofa", "15:30", "17:00")]);

    expect(sofa).toMatchObject({ at: 930, minutes: 90 });
  });

  it("are as wide as the hours when nothing else is on", () => {
    expect(placed(lasting("a", "10:00", "11:00"), lasting("b", "11:00", "12:00"))).toEqual([
      ["a", 0, 1],
      ["b", 0, 1],
    ]);
  });

  it("are side by side when they're on at the same time", () => {
    expect(
      placed(
        lasting("haircut", "16:00", "17:00"),
        lasting("sofa", "15:30", "17:00"),
        lasting("dinner", "19:00", "20:00"),
      ),
    ).toEqual([
      ["sofa", 0, 2],
      ["haircut", 1, 2],
      ["dinner", 0, 1],
    ]);
  });

  it("share the width with all that's joined to them, and take a column again once it's free", () => {
    expect(
      placed(
        lasting("long", "09:00", "12:00"),
        lasting("first", "09:30", "10:00"),
        lasting("second", "10:30", "11:00"),
      ),
    ).toEqual([
      ["long", 0, 2],
      ["first", 1, 2],
      ["second", 1, 2],
    ]);
  });

  it("don't lie over one another when they're too short to read", () => {
    expect(placed(lasting("a", "10:00", "10:05"), lasting("b", "10:10", "10:15"))).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
    ]);
  });
});

describe("what shares the width of a day", () => {
  it("is each group joined by being on at the same time", () => {
    const blocks = blocksOf([
      lasting("long", "09:00", "12:00"),
      lasting("first", "09:30", "10:00"),
      lasting("second", "11:30", "12:30"),
      lasting("later", "12:30", "13:00"),
    ]);

    expect(togetherIn(blocks).map((group) => group.map(({ date }) => date.item.id))).toEqual([
      ["long", "first", "second"],
      ["later"],
    ]);
    expect(togetherIn([])).toEqual([]);
  });
});

describe("the timeline", () => {
  it("starts at 7:00, or earlier for something that's on by then", () => {
    expect(firstHourOf([])).toBe(7);
    expect(firstHourOf([{ at: 5 * 60 + 40 }, { at: 600 }])).toBe(5);
  });

  it("starts something new at the half hour someone touched", () => {
    expect(startAt(10 * 60 + 29)).toBe(600);
    expect(startAt(10 * 60 + 31)).toBe(630);
    expect(startAt(24 * 60)).toBe(23.5 * 60);
  });
});

describe("something held over the timeline", () => {
  it("goes in steps of 15 minutes, and stays on the day", () => {
    expect(heldStart(607, 7)).toBe(600);
    expect(heldStart(608, 7)).toBe(615);
    expect(heldStart(100, 7)).toBe(420);
    expect(heldStart(2000, 7)).toBe(23.75 * 60);
  });

  it("ends where its edge is held, at least 15 minutes after it starts", () => {
    expect(heldLength(600, 690)).toBe(90);
    expect(heldLength(600, 500)).toBe(15);
    expect(heldLength(23 * 60, 2000)).toBe(60);
  });
});
