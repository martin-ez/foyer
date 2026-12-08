import { describe, expect, it } from "vitest";
import {
  flickPointsPerMillisecond,
  leafAngle,
  swipedTurn,
  turnLetGo,
  turnSteps,
} from "../src/page/page-turn";

const both = { canGoBack: true, canGoOn: true };

describe("turning a page with a swipe", () => {
  it("turns on as the swipe goes left and back as it goes right, by the page's width", () => {
    expect(swipedTurn(-100, 400, both)).toBe(0.25);
    expect(swipedTurn(300, 400, both)).toBe(-0.75);
    expect(swipedTurn(0, 400, both)).toBe(0);
  });

  it("turns no further than a whole page, however far the swipe goes", () => {
    expect(swipedTurn(-900, 400, both)).toBe(1);
    expect(swipedTurn(900, 400, both)).toBe(-1);
  });

  it("doesn't turn toward a page that isn't there", () => {
    expect(swipedTurn(-100, 400, { canGoBack: true, canGoOn: false })).toBe(0);
    expect(swipedTurn(100, 400, { canGoBack: false, canGoOn: true })).toBe(0);
    expect(swipedTurn(100, 400, { canGoBack: true, canGoOn: false })).toBe(-0.25);
  });

  it("doesn't turn a page with no width yet", () => {
    expect(swipedTurn(-100, 0, both)).toBe(0);
  });
});

describe("letting go of a page being turned", () => {
  const slow = flickPointsPerMillisecond / 2;
  const fast = flickPointsPerMillisecond * 2;

  it("turns the rest of the way once past halfway, and falls back before", () => {
    expect(turnLetGo(0.6, 0)).toBe(1);
    expect(turnLetGo(0.4, 0)).toBe(0);
    expect(turnLetGo(-0.6, 0)).toBe(-1);
    expect(turnLetGo(-0.4, 0)).toBe(0);
  });

  it("turns a page flicked its way, however little it turned", () => {
    expect(turnLetGo(0.1, -fast)).toBe(1);
    expect(turnLetGo(-0.1, fast)).toBe(-1);
    expect(turnLetGo(0.1, -slow)).toBe(0);
  });

  it("falls back from past halfway when flicked back", () => {
    expect(turnLetGo(0.8, fast)).toBe(0);
    expect(turnLetGo(-0.8, -fast)).toBe(0);
  });

  it("stays open when it hasn't turned", () => {
    expect(turnLetGo(0, -fast)).toBe(0);
  });
});

describe("the angle of a page as it turns", () => {
  it("lies flat across the whole page, and stands on its edge across none of it", () => {
    expect(leafAngle(1)).toBe(0);
    expect(leafAngle(0)).toBe(90);
    expect(leafAngle(0.5)).toBeCloseTo(60);
  });

  it("stays between flat and on its edge", () => {
    expect(leafAngle(1.5)).toBe(0);
    expect(leafAngle(-0.5)).toBe(90);
  });

  it("steps along a whole turn in order", () => {
    expect(turnSteps[0]).toBe(0);
    expect(turnSteps.at(-1)).toBe(1);
    expect([...turnSteps].sort((a, b) => a - b)).toEqual(turnSteps);
  });
});
