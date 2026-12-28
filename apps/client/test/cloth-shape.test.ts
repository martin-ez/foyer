import { squaresOfCloth } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { clothShape, seamAround } from "../src/design/cloth-shape";

type Point = { x: number; y: number };

const pointsOf = (line: string): Point[] =>
  [...line.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
const loopsOf = (line: string) => line.split("M").length - 1;
const boxOf = (points: Point[]) => {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

const reachOf = (parts: string[]) =>
  boxOf(pointsOf(parts.join(""))).map((at) => Math.round(at / 100));

describe("the outlines of a cloth", () => {
  it("stay within its squares, with the hem inside the edge", () => {
    const { edge, hem } = clothShape(squaresOfCloth("b-"));
    const [left = 0, top = 0, right = 0, bottom = 0] = boxOf(pointsOf(edge));
    expect(Math.min(left, top)).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(300);
    expect(bottom).toBeLessThanOrEqual(200);
    const inside = boxOf(pointsOf(hem.join("")));
    expect(inside[0]).toBeGreaterThan(left);
    expect(inside[1]).toBeGreaterThan(top);
    expect(inside[2]).toBeLessThan(right);
    expect(inside[3]).toBeLessThan(bottom);
  });

  it("go round each patch of a cloth on a ribbon", () => {
    expect(loopsOf(clothShape(squaresOfCloth("a-")).edge)).toBe(1);
    expect(loopsOf(clothShape(squaresOfCloth("p-")).edge)).toBe(2);
  });

  it("follow the corners of a cloth inwards too", () => {
    expect(clothShape(squaresOfCloth("a-")).hem).toHaveLength(4);
    expect(clothShape(squaresOfCloth("f-")).hem).toHaveLength(6);
    expect(clothShape(squaresOfCloth("k-")).hem).toHaveLength(12);
  });
});

describe("the seam around a blanket", () => {
  const ring = [0, 1, 2, 3, 5, 6, 7, 8].map((square) => ({
    x: square % 3,
    y: Math.floor(square / 3),
  }));

  it("goes round it and round each hole, in as many parts as it's asked for", () => {
    const parts = seamAround(ring, 4);
    expect(parts).toHaveLength(4);
    expect(loopsOf(parts.join(""))).toBe(8);
    expect(reachOf(parts)).toEqual([0, 0, 3, 3]);
  });

  it("goes round squares that only touch at a corner", () => {
    const parts = seamAround(
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      8,
    );
    expect(reachOf(parts)).toEqual([0, 0, 2, 2]);
  });
});
