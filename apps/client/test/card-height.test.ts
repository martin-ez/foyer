import { describe, expect, it } from "vitest";
import { cardHeight } from "../src/moving/card-height";

const sizes = { card: 50, screen: 834 };
const [byMouse, byFinger] = [true, false];

const cardAt = (y: number, holds: boolean, downAt = cardHeight(holds, 1)) => {
  const top = downAt(y, sizes);
  return { top, bottom: top + sizes.card };
};

describe("the card of what's held on a wide screen", () => {
  it.each([
    ["mouse", byMouse],
    ["finger", byFinger],
  ])("goes under the %s, and follows it down the screen", (_, holds) => {
    const downAt = cardHeight(holds, 1);

    expect(cardAt(300, holds, downAt).top).toBeGreaterThan(300);
    expect(cardAt(340, holds, downAt).top - cardAt(300, holds, downAt).top).toBe(40);
  });

  it.each([
    ["mouse", byMouse],
    ["finger", byFinger],
  ])("is whole on the screen wherever the %s is near its foot", (_, holds) => {
    const downAt = cardHeight(holds, 1);
    for (let y = 700; y <= sizes.screen; y += 1) {
      expect(cardAt(y, holds, downAt).bottom).toBeLessThan(sizes.screen);
    }
  });

  it("goes over a finger at the foot of the screen, which would hide it", () => {
    for (const y of [790, 810, sizes.screen]) {
      expect(cardAt(y, byFinger).bottom).toBeLessThan(y);
    }
  });

  it("stays over a finger that trembles where it went over it, and comes back under it higher up", () => {
    const downAt = cardHeight(byFinger, 1);
    let y = 700;
    while (cardAt(y, byFinger, downAt).top > y) y += 1;

    expect(cardAt(y - 2, byFinger, downAt).bottom).toBeLessThan(y - 2);
    expect(cardAt(y - 60, byFinger, downAt).top).toBeGreaterThan(y - 60);
  });
});
