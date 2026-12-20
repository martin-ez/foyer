import { describe, expect, it } from "vitest";
import { sizes } from "../src/design/tokens";
import { handleFit, handleWidth, reachForHandle } from "../src/text/handle-room";

const { handle } = sizes.typing;

function widthOf(fit: { add: number; grip: number; gap: number }): number {
  return fit.add + fit.grip + fit.gap;
}

describe("handleFit", () => {
  it("lays the handle out as drawn where its room holds it", () => {
    const drawn = { add: handle.add, grip: handle.grip, gap: handle.gap };
    expect(handleFit(handleWidth)).toEqual(drawn);
    expect(handleFit(200)).toEqual(drawn);
    expect(handleFit(Number.POSITIVE_INFINITY)).toEqual(drawn);
  });

  it("gives up the gap before the line first", () => {
    const fit = handleFit(handle.add + handle.grip + 3);
    expect(fit).toEqual({ add: handle.add, grip: handle.grip, gap: 3 });
  });

  it("narrows the + and the grip alike to fill a narrower room, with no gap", () => {
    for (const room of [sizes.margin.iPad, 34, 38]) {
      const fit = handleFit(room);
      expect(fit.gap).toBe(0);
      expect(widthOf(fit)).toBeCloseTo(room);
      expect(fit.add / fit.grip).toBeCloseTo(handle.add / handle.grip);
    }
  });

  it("keeps the + as wide as its picture where the room is narrowest", () => {
    const fit = handleFit(sizes.margin.phone);
    expect(fit.add).toBe(sizes.icon.round);
    expect(widthOf(fit)).toBe(sizes.margin.phone);
  });

  it("never takes more than its room", () => {
    expect(widthOf(handleFit(8))).toBe(8);
    expect(widthOf(handleFit(0))).toBe(0);
  });
});

describe("reachForHandle", () => {
  it("reaches into the desk only as far as the handle needs", () => {
    expect(reachForHandle(sizes.margin.desktop, 84)).toBe(handleWidth - sizes.margin.desktop);
    expect(reachForHandle(sizes.margin.iPad, 37)).toBe(handleWidth - sizes.margin.iPad);
  });

  it("reaches no further than the desk", () => {
    expect(reachForHandle(sizes.margin.desktop, 6)).toBe(6);
    expect(reachForHandle(sizes.margin.iPad, 0)).toBe(0);
  });

  it("doesn't reach where the margin already holds the handle", () => {
    expect(reachForHandle(handleWidth, 100)).toBe(0);
    expect(reachForHandle(80, 100)).toBe(0);
  });
});
