import { describe, expect, it } from "vitest";
import { strokeSpans } from "../src/design/strokes";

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
