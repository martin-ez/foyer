import { describe, expect, it } from "vitest";
import { type Line, strokeSpans, strokeThrough } from "../src/design/strokes";

describe("strokeSpans", () => {
  it("draws lines one after the other, each taking its share of their whole length", () => {
    const spans = strokeSpans([
      [0, 0, 30, 40],
      [30, 40, 30, 190],
    ]);

    expect(spans).toEqual([
      { line: [0, 0, 30, 40], length: 50, from: 0, to: 0.25 },
      { line: [30, 40, 30, 190], length: 150, from: 0.25, to: 1 },
    ]);
  });

  it("gives a line of no length no share of the drawing", () => {
    const spans = strokeSpans([
      [0, 0, 10, 0],
      [10, 0, 10, 0],
    ]);

    expect(spans.map(({ from, to }) => [from, to])).toEqual([
      [0, 1],
      [1, 1],
    ]);
  });

  it("draws lines that have no length at all at once", () => {
    expect(strokeSpans([[5, 5, 5, 5]])).toEqual([
      { line: [5, 5, 5, 5], length: 0, from: 0, to: 1 },
    ]);
  });

  it("has nothing to draw without lines", () => {
    expect(strokeSpans([])).toEqual([]);
  });
});

describe("strokeThrough", () => {
  const zigzag = [
    [0, 0],
    [10, 8],
    [20, 0],
    [30, 8],
    [40, 0],
  ] as const;

  function distanceToLines([x, y]: readonly [number, number], lines: Line[]): number {
    return Math.min(
      ...lines.map(([x1, y1, x2, y2]) => {
        const length = Math.hypot(x2 - x1, y2 - y1);
        const along =
          length === 0
            ? 0
            : Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / length ** 2));
        return Math.hypot(x - (x1 + (x2 - x1) * along), y - (y1 + (y2 - y1) * along));
      }),
    );
  }

  it("draws one unbroken stroke from its first point to its last, through each point between", () => {
    const lines = strokeThrough(zigzag, 0.1);

    expect(lines[0]?.slice(0, 2)).toEqual([0, 0]);
    expect(lines.at(-1)?.slice(2)).toEqual([40, 0]);
    lines.slice(1).forEach(([x1, y1], index) => {
      expect([x1, y1]).toEqual(lines[index]?.slice(2));
    });
    for (const point of zigzag) expect(distanceToLines(point, lines)).toBeLessThanOrEqual(0.1);
  });

  it("curves between its points rather than going straight from one to the next", () => {
    expect(strokeThrough(zigzag, 0.1).length).toBeGreaterThan(zigzag.length - 1);
  });

  it("draws fewer lines the further from the curve they may lie", () => {
    expect(strokeThrough(zigzag, 1).length).toBeLessThan(strokeThrough(zigzag, 0.05).length);
  });

  it("draws points in a straight row as one line, and two points as the line between them", () => {
    expect(
      strokeThrough(
        [
          [0, 0],
          [5, 5],
          [10, 10],
        ],
        0.1,
      ),
    ).toEqual([[0, 0, 10, 10]]);
    expect(
      strokeThrough(
        [
          [2, 3],
          [8, 1],
        ],
        0.1,
      ),
    ).toEqual([[2, 3, 8, 1]]);
  });

  it("draws nothing through fewer than two points", () => {
    expect(strokeThrough([[4, 4]], 0.1)).toEqual([]);
    expect(strokeThrough([], 0.1)).toEqual([]);
  });
});
