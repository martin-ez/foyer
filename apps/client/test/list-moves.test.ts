import { describe, expect, it } from "vitest";
import { dropAfter, type LaidOutRow, partedRows, stepAfter } from "../src/tasks/list-moves";

function laidOut(...rows: [id: string, depth: number][]): LaidOutRow[] {
  return rows.map(([id, depth], index) => ({ id, depth, y: index * 40, height: 40 }));
}

const list = laidOut(["milk", 0], ["party", 0], ["cake", 1], ["drinks", 1], ["bread", 0]);

describe("dropAfter", () => {
  it("leaves a row where it is until its middle passes the middle of the next", () => {
    expect(dropAfter(list, "milk", 0)).toBe(undefined);
    expect(dropAfter(list, "milk", 50)).toBe(undefined);
    expect(dropAfter(list, "bread", -50)).toBe(undefined);
  });

  it("puts a row after another once its middle passes the middle of that one and the rows under it", () => {
    expect(dropAfter(list, "milk", 70)).toBe(undefined);
    expect(dropAfter(list, "milk", 90)).toBe("party");
    expect(dropAfter(list, "milk", 200)).toBe("bread");
  });

  it("puts a row first once it's dragged above the middle of the first", () => {
    expect(dropAfter(list, "bread", -100)).toBe("milk");
    expect(dropAfter(list, "bread", -170)).toBe(null);
  });

  it("moves a row only among those under the same item", () => {
    expect(dropAfter(list, "cake", 50)).toBe("drinks");
    expect(dropAfter(list, "drinks", -40)).toBe(null);
    expect(dropAfter(list, "cake", 200)).toBe("drinks");
    expect(dropAfter(list, "drinks", -200)).toBe(null);
  });

  it("says nothing of a row that isn't there", () => {
    expect(dropAfter(list, "eggs", 40)).toBe(undefined);
  });
});

describe("stepAfter", () => {
  it("moves a row one place up or down among those beside it, past the rows under them", () => {
    expect(stepAfter(list, "bread", "up")).toBe("milk");
    expect(stepAfter(list, "party", "up")).toBe(null);
    expect(stepAfter(list, "milk", "down")).toBe("party");
    expect(stepAfter(list, "party", "down")).toBe("bread");
  });

  it("can't move the first row up or the last down, among those under the same item", () => {
    expect(stepAfter(list, "milk", "up")).toBe(undefined);
    expect(stepAfter(list, "bread", "down")).toBe(undefined);
    expect(stepAfter(list, "cake", "up")).toBe(undefined);
    expect(stepAfter(list, "drinks", "down")).toBe(undefined);
    expect(stepAfter(list, "cake", "down")).toBe("drinks");
  });

  it("says nothing of a row that isn't there", () => {
    expect(stepAfter(list, "eggs", "up")).toBe(undefined);
  });
});

describe("partedRows", () => {
  const gap = 4;
  const spaced = list.map((row, index) => ({ ...row, y: index * 44 }));
  const shifts = (id: string, land: Parameters<typeof partedRows>[2]) =>
    Object.fromEntries(partedRows(spaced, id, land, gap).shifts);
  const lands = (id: string, land: Parameters<typeof partedRows>[2]) =>
    partedRows(spaced, id, land, gap).lands;

  it("closes the rows up behind a row carried off, with the rows under it", () => {
    expect(shifts("milk", "nowhere")).toEqual({ party: -44, cake: -44, drinks: -44, bread: -44 });
    expect(shifts("party", "nowhere")).toEqual({ milk: 0, bread: -132 });
    expect(lands("party", "nowhere")).toBe(null);
  });

  it("leaves the rows as they lie while it would land back in its place", () => {
    expect(shifts("party", "home")).toEqual({});
    expect(lands("party", "home")).toBe(0);
    expect(shifts("party", { after: "milk" })).toEqual({ milk: 0, bread: 0 });
    expect(lands("party", { after: "milk" })).toBe(0);
  });

  it("parts the rows where it would land, past the rows under the one it goes after", () => {
    expect(shifts("milk", { after: "party" })).toEqual({
      party: -44,
      cake: -44,
      drinks: -44,
      bread: 0,
    });
    expect(lands("milk", { after: "party" })).toBe(132);
    expect(shifts("cake", { after: "drinks" })).toEqual({
      milk: 0,
      party: 0,
      drinks: -44,
      bread: 0,
    });
    expect(lands("cake", { after: "drinks" })).toBe(44);
  });

  it("parts the rows above it to land higher up, or first", () => {
    expect(shifts("bread", { after: "milk" })).toEqual({
      milk: 0,
      party: 44,
      cake: 44,
      drinks: 44,
    });
    expect(lands("bread", { after: "milk" })).toBe(-132);
    expect(shifts("bread", { after: null })).toEqual({ milk: 44, party: 44, cake: 44, drinks: 44 });
    expect(lands("bread", { after: null })).toBe(-176);
  });

  it("lands a row after the last one, a gap below it", () => {
    expect(shifts("milk", { after: "bread" })).toEqual({
      party: -44,
      cake: -44,
      drinks: -44,
      bread: -44,
    });
    expect(lands("milk", { after: "bread" })).toBe(176);
  });

  it("says nothing of a row that isn't there", () => {
    expect(shifts("eggs", { after: null })).toEqual({});
    expect(lands("eggs", "home")).toBe(null);
  });
});
