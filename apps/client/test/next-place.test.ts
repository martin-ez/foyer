import { describe, expect, it } from "vitest";
import type { Place } from "../src/cards/card-contents";
import { letGoPoints } from "../src/design/tokens";
import { placeBeside, swipeRests, wayAfterSwipe, wayOf } from "../src/shell/next-place";

const home: Place = { kind: "space", spaceId: "019a8f4e-5c00-7000-8000-0000000000a1" };
const garden: Place = { kind: "space", spaceId: "019a8f4e-5c00-7000-8000-0000000000a2" };
const row: Place[] = [{ kind: "calendar" }, { kind: "inbox" }, home, garden];

describe("placeBeside", () => {
  it("gives the place after or before in the row's order", () => {
    expect(placeBeside(row, { kind: "inbox" }, 1)).toEqual(home);
    expect(placeBeside(row, { kind: "inbox" }, -1)).toEqual({ kind: "calendar" });
    expect(placeBeside(row, home, 1)).toEqual(garden);
  });

  it("gives none past either end of the row", () => {
    expect(placeBeside(row, { kind: "calendar" }, -1)).toBeNull();
    expect(placeBeside(row, garden, 1)).toBeNull();
  });

  it("gives none beside a place that isn't in the row, such as an archived space", () => {
    const archived: Place = { kind: "space", spaceId: "019a8f4e-5c00-7000-8000-0000000000a9" };

    expect(placeBeside(row, archived, 1)).toBeNull();
    expect(placeBeside(row, archived, -1)).toBeNull();
  });
});

describe("wayOf", () => {
  it("goes on to the next place as the finger moves left, and back as it moves right", () => {
    expect(wayOf(-0.1)).toBe(1);
    expect(wayOf(0.1)).toBe(-1);
    expect(wayOf(0)).toBeNull();
  });
});

describe("swipeRests", () => {
  it("rests a whole width toward each place there is beside it", () => {
    expect(swipeRests(true, true)).toEqual([-1, 0, 1]);
    expect(swipeRests(false, true)).toEqual([-1, 0]);
    expect(swipeRests(true, false)).toEqual([0, 1]);
    expect(swipeRests(false, false)).toEqual([0]);
  });
});

describe("wayAfterSwipe", () => {
  const rests = swipeRests(true, true);
  const along = { ...letGoPoints.along, flick: 0.002 };

  it("goes to the place beside once let go past a third of the row", () => {
    expect(wayAfterSwipe(rests, -0.34, 0, along)).toBe(1);
    expect(wayAfterSwipe(rests, 0.34, 0, along)).toBe(-1);
  });

  it("comes back when let go before a third of the row", () => {
    expect(wayAfterSwipe(rests, -0.3, 0, along)).toBeNull();
    expect(wayAfterSwipe(rests, 0.3, 0, along)).toBeNull();
  });

  it("goes however short the swipe when it's flicked that way", () => {
    expect(wayAfterSwipe(rests, -0.05, -0.003, along)).toBe(1);
    expect(wayAfterSwipe(rests, -0.05, 0.003, along)).toBeNull();
  });

  it("comes back at the end of the row, with no place that way", () => {
    expect(wayAfterSwipe(swipeRests(true, false), -0.6, -0.003, along)).toBeNull();
  });
});
