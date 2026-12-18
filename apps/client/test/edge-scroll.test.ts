import { describe, expect, it } from "vitest";
import { edgeReach, listScrolled, towardsEdge } from "../src/design/edge-scroll";
import { dragScroll } from "../src/design/tokens";

const shown = { top: 100, bottom: 900 };
const { edge, fastest } = dragScroll;

describe("edgeReach", () => {
  it("reaches the edge's points in from a list's top and bottom", () => {
    expect(edgeReach(shown)).toBe(edge);
  });

  it("reaches a quarter of the way into a list too short for its edges", () => {
    expect(edgeReach({ top: 100, bottom: 300 })).toBe(50);
  });

  it("reaches nowhere into a list that doesn't show", () => {
    expect(edgeReach({ top: 300, bottom: 100 })).toBe(0);
  });
});

describe("towardsEdge", () => {
  it("scrolls nowhere while the finger is clear of both edges", () => {
    expect(towardsEdge(500, shown)).toBe(0);
    expect(towardsEdge(shown.top + edge, shown)).toBe(0);
    expect(towardsEdge(shown.bottom - edge, shown)).toBe(0);
  });

  it("scrolls up near the top and down near the foot, faster the nearer", () => {
    const nearTop = towardsEdge(shown.top + edge / 2, shown);
    const atTop = towardsEdge(shown.top + 1, shown);
    expect(nearTop).toBeLessThan(0);
    expect(atTop).toBeLessThan(nearTop);

    const nearFoot = towardsEdge(shown.bottom - edge / 2, shown);
    const atFoot = towardsEdge(shown.bottom - 1, shown);
    expect(nearFoot).toBeGreaterThan(0);
    expect(atFoot).toBeGreaterThan(nearFoot);
  });

  it("scrolls at its fastest past either edge, as over a title or a keyboard", () => {
    expect(towardsEdge(shown.top - 200, shown)).toBe(-1);
    expect(towardsEdge(shown.bottom + 200, shown)).toBe(1);
  });

  it("keeps a short list's edges to a quarter of it each, leaving its middle still", () => {
    const short = { top: 100, bottom: 300 };
    expect(towardsEdge(150, short)).toBe(0);
    expect(towardsEdge(149, short)).toBeLessThan(0);
    expect(towardsEdge(251, short)).toBeGreaterThan(0);
  });
});

describe("listScrolled", () => {
  it("scrolls at the fastest past an edge, for as long as it has", () => {
    expect(listScrolled({ at: 1000, shown, scrolled: 50, most: 2000, elapsed: 100 })).toBe(
      50 + fastest * 100,
    );
    expect(listScrolled({ at: 0, shown, scrolled: 500, most: 2000, elapsed: 100 })).toBe(
      500 - fastest * 100,
    );
  });

  it("stops at the top and at the foot of the list", () => {
    expect(listScrolled({ at: 0, shown, scrolled: 10, most: 2000, elapsed: 1000 })).toBe(0);
    expect(listScrolled({ at: 1000, shown, scrolled: 1990, most: 2000, elapsed: 1000 })).toBe(2000);
  });

  it("stays where it is while the finger is clear of the edges", () => {
    expect(listScrolled({ at: 500, shown, scrolled: 300, most: 2000, elapsed: 1000 })).toBe(300);
  });

  it("never scrolls back the other way, as when the list has grown shorter than it's scrolled", () => {
    expect(listScrolled({ at: 1000, shown, scrolled: 600, most: 400, elapsed: 16 })).toBe(600);
    expect(listScrolled({ at: 1000, shown, scrolled: 0, most: -50, elapsed: 16 })).toBe(0);
  });
});
