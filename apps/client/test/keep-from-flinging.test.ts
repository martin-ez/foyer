import { describe, expect, it } from "vitest";
import { keepFromFlinging } from "../src/design/keep-from-flinging";

type Place = [x: number, y: number];

function fingerOnSwiped() {
  const page = new EventTarget();
  const stop = keepFromFlinging(page as HTMLElement);
  const touch = (type: string, places: Place[]) => {
    const touches = places.map(([clientX, clientY]) => ({ clientX, clientY }));
    return page.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { touches }));
  };
  return {
    stop,
    down: (...places: Place[]) => touch("touchstart", places),
    move: (...places: Place[]): "scrolls" | "stays" =>
      touch("touchmove", places) ? "scrolls" : "stays",
  };
}

describe("a finger on what's swiped", () => {
  it("never scrolls the page once it sets off to a side, wherever it goes then", () => {
    const { down, move } = fingerOnSwiped();
    down([300, 400]);
    expect(move([291, 402])).toBe("stays");
    expect(move([200, 402])).toBe("stays");
    expect(move([200, 600])).toBe("stays");
  });

  it("scrolls the page when it sets off down, also once it turns aside", () => {
    const { down, move } = fingerOnSwiped();
    down([300, 400]);
    expect(move([298, 380])).toBe("scrolls");
    expect(move([200, 380])).toBe("scrolls");
  });

  it("is left alone when it only strays a little, as in a tap", () => {
    const { down, move } = fingerOnSwiped();
    down([300, 400]);
    expect(move([304, 401])).toBe("scrolls");
    expect(move([309, 401])).toBe("scrolls");
  });

  it("counts from where it comes down each time", () => {
    const { down, move } = fingerOnSwiped();
    down([300, 400]);
    move([200, 400]);
    down([200, 400]);
    expect(move([200, 380])).toBe("scrolls");
  });

  it("goes on as it set off when another finger lands", () => {
    const { down, move } = fingerOnSwiped();
    down([300, 400]);
    move([200, 400]);
    down([200, 400], [100, 100]);
    expect(move([200, 500], [100, 100])).toBe("stays");
  });

  it("scrolls the page as usual once it's no longer kept from it", () => {
    const { stop, down, move } = fingerOnSwiped();
    stop();
    down([300, 400]);
    expect(move([200, 400])).toBe("scrolls");
  });
});
