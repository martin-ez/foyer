import { describe, expect, it } from "vitest";
import { pile } from "../src/design/tokens";
import {
  cardAt,
  cardBox,
  cardPlaces,
  liftingPlaces,
  type PaperStand,
  pileOf,
  titledPaper,
  towardsCard,
} from "../src/shell/pile-places";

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

describe("liftingPlaces", () => {
  it("lifts a fanned card where it lay, while the others sink back into the corner", () => {
    const fanned = cardPlaces(3, 390, { fanned: true, lifted: 1 });
    const corner = cardPlaces(2, 390);

    expect(liftingPlaces(3, 390, 1, { fanned: true })).toEqual([corner[0], fanned[1], corner[1]]);
    const first = cardPlaces(3, 390, { fanned: true, lifted: 0 });
    expect(liftingPlaces(3, 390, 0, { fanned: true })).toEqual([first[0], corner[0], corner[1]]);
  });

  it("lifts a card from the corner where it lies, while the others close up there", () => {
    const corner = cardPlaces(2, 390);

    expect(liftingPlaces(3, 390, 2)).toEqual([
      corner[0],
      corner[1],
      cardPlaces(3, 390, { lifted: 2 })[2],
    ]);
  });

  it("lifts a lone card in the corner where it lies", () => {
    expect(liftingPlaces(1, 390, 0, { cardWidth: 124 })).toEqual(
      cardPlaces(1, 390, { lifted: 0, cardWidth: 124 }),
    );
  });
});

describe("cardBox", () => {
  it("puts a card's top as far above the view's foot as it shows", () => {
    expect(cardBox({ left: 22, width: 112, shows: 98, turn: -4 }, 700)).toEqual({
      left: 22,
      top: 602,
      width: 112,
    });
  });
});

describe("towardsCard", () => {
  const card = { left: 22, top: 602, width: 112 };

  it("shrinks a paper from where it starts to as small as its card, at its card's top", () => {
    expect(towardsCard(150, card, 390)).toEqual({ from: 150, to: 602, scale: 112 / 390, left: 22 });
  });

  it("keeps a paper whole that doesn't shrink, or would start past its card", () => {
    expect(towardsCard(null, card, 390)).toBeNull();
    expect(towardsCard(602, card, 390)).toBeNull();
    expect(towardsCard(0, card, 0)).toBeNull();
  });
});

describe("titledPaper", () => {
  const stand = (over: Partial<PaperStand>): PaperStand => ({
    leaving: false,
    resting: false,
    pulled: false,
    held: false,
    wouldLie: false,
    ...over,
  });

  it("titles the view with the paper lying over the list, once it rests there", () => {
    expect(titledPaper([stand({ resting: true })])).toBe(0);
    expect(titledPaper([stand({ leaving: true }), stand({ resting: true })])).toBe(1);
  });

  it("keeps the list's title while a paper is on its way over it or back", () => {
    expect(titledPaper([])).toBeNull();
    expect(titledPaper([stand({})])).toBeNull();
    expect(titledPaper([stand({ leaving: true })])).toBeNull();
  });

  it("keeps a pulled paper's title until the pull passes where it would go", () => {
    expect(titledPaper([stand({ held: true, pulled: true, wouldLie: true })])).toBe(0);
    expect(titledPaper([stand({ held: true, pulled: true, wouldLie: false })])).toBeNull();
    expect(titledPaper([stand({ held: true, wouldLie: true })])).toBeNull();
  });
});
