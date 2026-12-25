import { describe, expect, it } from "vitest";
import {
  backFrom,
  companionOf,
  levelAt,
  moveBetween,
  namedAbove,
  openedFrom,
  type Step,
  sheetOf,
  type Trail,
  upTo,
  withOpened,
  withTurned,
} from "../src/frame/trail";

const today: Step = { id: "today", way: "place" };
const goose: Step = { id: "goose", way: "row" };
const tin: Step = { id: "tin", way: "row" };
const manual: Step = { id: "manual", way: "link" };
const boiler: Step = { id: "boiler", way: "row" };

describe("withOpened", () => {
  it("adds a page after the one it's opened from", () => {
    expect(withOpened([today, goose], tin)).toEqual([today, goose, tin]);
  });

  it("goes back to a page that's already open instead of opening it twice", () => {
    expect(withOpened([today, goose, tin], { id: "goose", way: "link" })).toEqual([today, goose]);
  });
});

describe("openedFrom", () => {
  it("closes what was open after the page it's opened from", () => {
    expect(openedFrom([today, goose, tin], 0, boiler)).toEqual([today, boiler]);
    expect(openedFrom([today, goose], 1, tin)).toEqual([today, goose, tin]);
  });

  it("closes nothing when it's what's open there already", () => {
    expect(openedFrom([today, goose, tin], 0, goose)).toEqual([today, goose, tin]);
  });

  it("goes by the last row that opened what's there, and closes nothing", () => {
    const [tuesday, friday] = ["goose 2026-12-22", "goose 2026-12-25"];
    const listed: Step = { id: "goose", way: "listed", row: tuesday };
    const again: Step = { ...listed, row: friday };
    expect(openedFrom([today, listed, tin], 0, again)).toEqual([today, again, tin]);
    const trail: Trail = [today, listed, tin];
    expect(openedFrom(trail, 0, listed)).toBe(trail);
  });

  it("goes back up to a page it was opened from", () => {
    expect(openedFrom([today, goose, tin], 2, { id: "goose", way: "link" })).toEqual([
      today,
      goose,
    ]);
  });
});

describe("levelAt", () => {
  it("counts from the place in the menu down", () => {
    const trail: Trail = [today, goose, tin];
    expect(trail.map((_, index) => levelAt(trail, index))).toEqual([0, 1, 2]);
  });

  it("starts over from the page a link led to", () => {
    const trail: Trail = [today, goose, manual, boiler];
    expect(trail.map((_, index) => levelAt(trail, index))).toEqual([0, 1, 1, 2]);
  });
});

describe("turning a page into another", () => {
  const calendar: Step = { id: "calendar", way: "place" };
  const monday: Step = { id: "2026-12-21", way: "row" };

  it("puts it in the place of the last one", () => {
    expect(withTurned([calendar, monday], "2026-12-22")).toEqual([
      calendar,
      { id: "2026-12-22", way: "row" },
    ]);
  });

  it("keeps two days on the same sheet, and nothing else", () => {
    expect(sheetOf([calendar, monday])).toBe(sheetOf([calendar, { ...monday, id: "2027-01-01" }]));
    expect(sheetOf([today, goose])).not.toBe(sheetOf([today, tin]));
    expect(sheetOf([calendar, monday, goose])).not.toBe(sheetOf([calendar, monday]));
  });
});

describe("backFrom", () => {
  it("leads to the page before", () => {
    expect(backFrom([today, goose, tin])).toEqual([today, goose]);
  });

  it("leads nowhere from a place of the menu", () => {
    expect(backFrom([today])).toBeNull();
  });
});

describe("namedAbove", () => {
  const names = (trail: Trail) => namedAbove(trail).map(({ id }) => id);

  it("names every page above, from the place in the menu down", () => {
    expect(names([today, goose, tin])).toEqual(["today", "goose"]);
  });

  it("names nothing on a place of the menu", () => {
    expect(names([today])).toEqual([]);
  });

  it("names only the page with the link after following one", () => {
    expect(names([today, boiler, manual])).toEqual(["boiler"]);
  });

  it("starts over from the page a link led to", () => {
    expect(names([today, boiler, manual, tin])).toEqual(["manual"]);
  });

  it("names only the day whose list it was opened from", () => {
    const day: Step = { id: "2026-12-21", way: "row" };
    const listed: Step = { id: "goose", way: "listed" };
    expect(namedAbove([today, day, listed]).map(({ id }) => id)).toEqual(["2026-12-21"]);
  });

  it("says where in the trail each name is", () => {
    expect(namedAbove([today, boiler, manual, tin, goose])).toEqual([
      { id: "manual", index: 2 },
      { id: "tin", index: 3 },
    ]);
  });
});

describe("moveBetween", () => {
  it("opens a page over the one before", () => {
    expect(moveBetween([today], [today, goose])).toEqual({
      shallower: [today],
      deeper: [today, goose],
      up: false,
    });
  });

  it("goes back up, however far", () => {
    expect(moveBetween([today, goose, tin], [today])).toEqual({
      shallower: [today],
      deeper: [today, goose, tin],
      up: true,
    });
  });

  it("has no move between places that don't lead to each other", () => {
    expect(moveBetween([today, goose], [{ id: "inbox", way: "place" }])).toBeNull();
  });
});

describe("upTo", () => {
  it("ends at the page asked for", () => {
    expect(upTo([today, goose, tin], 1)).toEqual([today, goose]);
  });
});

describe("companionOf", () => {
  const besideOf = (id: string) => (id === "today" ? "hours" : null);

  it("stands beside a place that has one, until something opens from it", () => {
    expect(companionOf([today], besideOf)).toEqual([{ id: "hours", way: "place" }]);
    expect(companionOf([today, goose], besideOf)).toEqual([]);
    expect(companionOf([{ id: "inbox", way: "place" }], besideOf)).toEqual([]);
  });
});
