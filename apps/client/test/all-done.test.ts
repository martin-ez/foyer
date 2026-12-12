import { describe, expect, it } from "vitest";
import { tickedTheLast } from "../src/today/all-done";

const me = "019a8f4e-5c00-7000-8000-0000000000e1";
const housemate = "019a8f4e-5c00-7000-8000-0000000000e2";

describe("tickedTheLast", () => {
  it("says a member ticked the last open task when their tick leaves none open", () => {
    expect(tickedTheLast(me, new Set(["a"]), new Set(), new Map([["a", me]]))).toBe(true);
  });

  it("counts the last tasks ticked at once, such as a task and those under it", () => {
    const ticked = new Map([
      ["a", me],
      ["b", me],
      ["c", housemate],
    ]);

    expect(tickedTheLast(me, new Set(["a", "b"]), new Set(), ticked)).toBe(true);
  });

  it("doesn't while a task is still open", () => {
    expect(tickedTheLast(me, new Set(["a", "b"]), new Set(["b"]), new Map([["a", me]]))).toBe(
      false,
    );
  });

  it("doesn't when someone else ticked the last open task", () => {
    expect(tickedTheLast(me, new Set(["a"]), new Set(), new Map([["a", housemate]]))).toBe(false);
  });

  it("doesn't when the last open task left the list without a tick, such as moved to another day", () => {
    expect(tickedTheLast(me, new Set(["a"]), new Set(), new Map())).toBe(false);
  });

  it("doesn't for a list that showed nothing open", () => {
    expect(tickedTheLast(me, new Set(), new Set(), new Map([["a", me]]))).toBe(false);
  });
});
