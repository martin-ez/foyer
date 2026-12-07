import { describe, expect, it } from "vitest";
import { dropAfter, type LaidOutRow, stepAfter } from "../src/tasks/list-moves";

/** Rows 40 points high, one under the other, each at the depth given. */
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
