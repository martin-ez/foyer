import { describe, expect, it } from "vitest";
import { pile } from "../src/design/tokens";
import { cardAt, cardPlaces, pileOf } from "../src/shell/pile-places";

describe("pileOf", () => {
  it("holds the papers that lie nowhere else, in their order", () => {
    const papers = ["page", "week", "month"];

    expect(pileOf(papers, null)).toEqual(["page", "week", "month"]);
    expect(pileOf(papers, "week")).toEqual(["page", "month"]);
    expect(pileOf(papers, "page", "month")).toEqual(["week"]);
    expect(pileOf(["notebook"], "notebook")).toEqual([]);
  });
});

describe("cardPlaces", () => {
  it("lays the cards in the corner, turned, each behind showing more of itself", () => {
    const places = cardPlaces(3, 390);

    expect(places.map(({ left }) => left)).toEqual(pile.slots.map(({ left }) => left));
    expect(places.every(({ width }) => width === pile.card.width)).toBe(true);
    expect(cardPlaces(2, 390)).toEqual(places.slice(0, 2));
  });

  it("lifts a card held in the corner where it lies, as wide as it's drawn", () => {
    const [held] = cardPlaces(1, 390, { lifted: 0, cardWidth: 124 });
    const [slot] = pile.slots;

    expect(held).toEqual({
      left: slot?.left,
      width: 124,
      shows: pile.fanned.lifted,
      turn: slot?.turn,
    });
    expect(cardPlaces(1, 390, { cardWidth: 124 })[0]?.shows).toBe(slot?.shows);
  });

  it("fans three cards across the width, the middle one higher, and lifts the one held", () => {
    const places = cardPlaces(3, 390, { fanned: true });
    const across = (390 - 2 * pile.fanned.inset - 2 * pile.fanned.gap) / 3;

    expect(places.map(({ left }) => left)).toEqual([
      pile.fanned.inset,
      pile.fanned.inset + across + pile.fanned.gap,
      pile.fanned.inset + 2 * (across + pile.fanned.gap),
    ]);
    expect(places.map(({ shows }) => shows)).toEqual([
      pile.fanned.shows,
      pile.fanned.middle,
      pile.fanned.shows,
    ]);
    expect(cardPlaces(3, 390, { fanned: true, lifted: 2 })[2]?.shows).toBe(pile.fanned.lifted);
  });

  it("fans two cards in the middle", () => {
    const [first, second] = cardPlaces(2, 390, { fanned: true });

    expect(first && second && first.left + (second.left + second.width) - 390).toBeCloseTo(0);
  });
});

describe("cardAt", () => {
  it("finds the fanned card nearest a finger, past the edges too", () => {
    const places = cardPlaces(3, 390, { fanned: true });

    expect(cardAt(0, places)).toBe(0);
    expect(cardAt(195, places)).toBe(1);
    expect(cardAt(400, places)).toBe(2);
    expect(cardAt(100, [])).toBeNull();
  });
});
