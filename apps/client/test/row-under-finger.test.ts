import { describe, expect, it } from "vitest";
import { cardUnder, edgeSpeed, nearestCard } from "../src/cards/row-under-finger";

describe("edgeSpeed", () => {
  const edge = { within: 50, fastest: 1000 };

  it("leaves the row where the finger holds it away from the screen's edges", () => {
    expect(edgeSpeed(200, 200, 400, edge)).toBe(0);
  });

  it("carries the row on toward the edge the finger is near, faster the closer it is", () => {
    expect(edgeSpeed(25, 200, 400, edge)).toBe(-500);
    expect(edgeSpeed(0, 200, 400, edge)).toBe(-1000);
    expect(edgeSpeed(375, 200, 400, edge)).toBe(500);
    expect(edgeSpeed(400, 200, 400, edge)).toBe(1000);
  });

  it("waits for a finger that took hold near an edge to move nearer it", () => {
    expect(edgeSpeed(30, 30, 400, edge)).toBe(0);
    expect(edgeSpeed(15, 30, 400, edge)).toBe(-500);
    expect(edgeSpeed(390, 390, 400, edge)).toBe(0);
  });
});

describe("cardUnder", () => {
  const row = { start: 100, width: 300, overlap: 100, count: 4, up: -1 };

  it("finds the card whose edge shows under the finger, each lying over the one before", () => {
    expect(cardUnder(150, row)).toBe(0);
    expect(cardUnder(310, row)).toBe(1);
    expect(cardUnder(650, row)).toBe(2);
  });

  it("finds the last card across its whole width", () => {
    expect(cardUnder(999, row)).toBe(3);
  });

  it("finds no card beside the row", () => {
    expect(cardUnder(99, row)).toBe(-1);
    expect(cardUnder(1000, row)).toBe(-1);
    expect(cardUnder(500, { ...row, count: 0 })).toBe(-1);
  });

  it("moves on from the card pointed at as soon as the next card's edge shows, without grace", () => {
    expect(cardUnder(300, { ...row, up: 0 })).toBe(1);
    expect(cardUnder(299, { ...row, up: 1 })).toBe(0);
  });

  it("keeps to the card pointed at until the finger is the grace past its edges", () => {
    expect(cardUnder(307, { ...row, up: 0 }, 8)).toBe(0);
    expect(cardUnder(308, { ...row, up: 0 }, 8)).toBe(1);
    expect(cardUnder(293, { ...row, up: 1 }, 8)).toBe(1);
    expect(cardUnder(291, { ...row, up: 1 }, 8)).toBe(0);
  });
});

describe("nearestCard", () => {
  it("rounds to the nearest card, within the row", () => {
    expect(nearestCard(1.4, 4)).toBe(1);
    expect(nearestCard(1.6, 4)).toBe(2);
    expect(nearestCard(-0.4, 4)).toBe(0);
    expect(nearestCard(3.7, 4)).toBe(3);
  });
});
