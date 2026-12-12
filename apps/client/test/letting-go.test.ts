import { describe, expect, it } from "vitest";
import {
  crossesLetGo,
  FingerSpeed,
  pastTheEnds,
  restAfterLetGo,
  stillMovingWithinMs,
} from "../src/design/letting-go";

const pull = { goesOnAt: 0.3, flick: 0.5 };
const turn = { goesOnAt: 0.5, flick: 0.2 };

describe("where paper let go of comes to rest", () => {
  it("goes on once it's past its let-go point, and falls back before it", () => {
    expect(restAfterLetGo([0, 1000], 0, 400, 0, pull)).toBe(1000);
    expect(restAfterLetGo([0, 1000], 0, 200, 0, pull)).toBe(0);
  });

  it("measures the let-go point from the rest it came from", () => {
    expect(restAfterLetGo([0, 1000], 1000, 600, 0, pull)).toBe(0);
    expect(restAfterLetGo([0, 1000], 1000, 800, 0, pull)).toBe(1000);
  });

  it("finishes the move when flicked, however little it went", () => {
    expect(restAfterLetGo([0, 1000], 0, 10, 0.8, pull)).toBe(1000);
    expect(restAfterLetGo([0, 1000], 1000, 990, -0.8, pull)).toBe(0);
  });

  it("goes back when flicked back, however far it went", () => {
    expect(restAfterLetGo([0, 1000], 0, 900, -0.8, pull)).toBe(0);
  });

  it("settles slowly by where it is, when not flicked", () => {
    expect(restAfterLetGo([0, 1000], 0, 400, 0.2, pull)).toBe(1000);
    expect(restAfterLetGo([0, 1000], 0, 200, 0.2, pull)).toBe(0);
  });

  it("turns a page on or back past halfway, or with a flick, where there's a page that way", () => {
    const turns = [-1, 0, 1];
    expect(restAfterLetGo(turns, 0, 0.6, 0, turn)).toBe(1);
    expect(restAfterLetGo(turns, 0, 0.4, 0, turn)).toBe(0);
    expect(restAfterLetGo(turns, 0, -0.6, 0, turn)).toBe(-1);
    expect(restAfterLetGo(turns, 0, 0.1, 0.3, turn)).toBe(1);
    expect(restAfterLetGo(turns, 0, -0.1, -0.3, turn)).toBe(-1);
    expect(restAfterLetGo(turns, 0, 0.8, -0.3, turn)).toBe(0);
    expect(restAfterLetGo([0, 0, 1], 0, -0.6, 0, turn)).toBe(0);
  });

  it("stays where it lies when let go on a rest, even flicked", () => {
    expect(restAfterLetGo([-1, 0, 1], 0, 0, 0.3, turn)).toBe(0);
  });

  it("brings the nearest of a row of rests to the front, or the next one flicked toward", () => {
    const row = [0, 1, 2, 3];
    expect(restAfterLetGo(row, 1, 1.4, 0, turn)).toBe(1);
    expect(restAfterLetGo(row, 1, 1.6, 0, turn)).toBe(2);
    expect(restAfterLetGo(row, 1, 1.2, 0.3, turn)).toBe(2);
    expect(restAfterLetGo(row, 1, 1.8, -0.3, turn)).toBe(1);
  });

  it("carries a hard flick along a row past several rests, where the row carries", () => {
    const cards = [0, 1, 2, 3, 4, 5];
    const along = { goesOnAt: 0.5, flick: 0.001 };
    expect(restAfterLetGo(cards, 1, 1.2, 0.02, along, true)).toBe(3);
    expect(restAfterLetGo(cards, 4, 3.8, -0.02, along, true)).toBe(2);
    expect(restAfterLetGo(cards, 1, 1.2, 0.06, along, true)).toBe(5);
    expect(restAfterLetGo(cards, 1, 1.2, 0.02, along)).toBe(2);
  });

  it("brings only the next rest of a row that carries on an ordinary flick", () => {
    const cards = [0, 1, 2, 3, 4, 5];
    const along = { goesOnAt: 0.5, flick: 0.001 };
    expect(restAfterLetGo(cards, 1, 1.4, 0.0075, along, true)).toBe(2);
    expect(restAfterLetGo(cards, 4, 3.6, -0.0075, along, true)).toBe(3);
  });

  it("still goes on to the next rest at least when a slow flick of a row carries it", () => {
    const along = { goesOnAt: 0.5, flick: 0.001 };
    expect(restAfterLetGo([0, 1, 2, 3], 1, 1.1, 0.001, along, true)).toBe(2);
    expect(restAfterLetGo([0, 1, 2, 3], 1, 0.9, -0.001, along, true)).toBe(0);
  });

  it("comes back to its first or last rest from past it", () => {
    expect(restAfterLetGo([0, 1, 2], 0, -0.3, 0, turn)).toBe(0);
    expect(restAfterLetGo([0, 1, 2], 2, 2.3, 0, turn)).toBe(2);
  });

  it("stays where it is when there's nowhere to rest", () => {
    expect(restAfterLetGo([], 0, 42, 0, turn)).toBe(42);
  });
});

describe("crossing the let-go point", () => {
  it("crosses it going on, and again coming back", () => {
    expect(crossesLetGo([0, 1000], 0, 250, 350, pull)).toBe(true);
    expect(crossesLetGo([0, 1000], 0, 350, 250, pull)).toBe(true);
  });

  it("doesn't cross it moving on one side of it", () => {
    expect(crossesLetGo([0, 1000], 0, 100, 250, pull)).toBe(false);
    expect(crossesLetGo([0, 1000], 0, 400, 900, pull)).toBe(false);
  });
});

describe("dragging past the first or last rest", () => {
  it("stops there", () => {
    expect(pastTheEnds([0, 1000], -50, "stop")).toBe(0);
    expect(pastTheEnds([0, 1000], 1200, "stop")).toBe(1000);
    expect(pastTheEnds([0, 1000], 600, "stop")).toBe(600);
  });

  it("slows down past it", () => {
    expect(pastTheEnds([0, 1, 2], -1, "slow")).toBeCloseTo(-0.3);
    expect(pastTheEnds([0, 1, 2], 3, "slow")).toBeCloseTo(2.3);
    expect(pastTheEnds([0, 1, 2], 1.5, "slow")).toBe(1.5);
  });

  it("stops at one end and slows down past the other, as asked for each", () => {
    const ends = { first: "stop", last: "slow" } as const;
    expect(pastTheEnds([0, 1], -1, ends)).toBe(0);
    expect(pastTheEnds([0, 1], 2, ends)).toBeCloseTo(1.3);
    expect(pastTheEnds([0, 1], 0.4, ends)).toBe(0.4);
    expect(pastTheEnds([0, 1], -1, { first: "slow", last: "stop" })).toBeCloseTo(-0.3);
    expect(pastTheEnds([0, 1], 2, { first: "slow", last: "stop" })).toBe(1);
  });
});

describe("how fast a finger lets go", () => {
  it("counts its moves lately", () => {
    const speed = new FingerSpeed();
    speed.start(0, 0);
    speed.move(20, 20);
    speed.move(40, 40);
    expect(speed.at(50)).toBe(1);
  });

  it("forgets its moves from longer ago", () => {
    const speed = new FingerSpeed();
    speed.start(0, 0);
    speed.move(100, 100);
    speed.move(110, 110);
    expect(speed.at(115)).toBe(1);
  });

  it("is still once the finger has rested before letting go", () => {
    const speed = new FingerSpeed();
    speed.start(0, 0);
    speed.move(40, 20);
    expect(speed.at(20 + stillMovingWithinMs + 1)).toBe(0);
  });

  it("is still when the finger never moved", () => {
    const speed = new FingerSpeed();
    speed.start(8, 0);
    expect(speed.at(10)).toBe(0);
  });
});
