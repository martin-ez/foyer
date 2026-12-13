import { describe, expect, it } from "vitest";
import { hatching, type Line, strokeSpans, strokeThrough } from "../src/design/strokes";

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

describe("hatching", () => {
  const within = (value: number, size: number) => value >= -1e-9 && value <= size + 1e-9;

  it("shades a box with strokes leaning up to the right, each within the box", () => {
    const strokes = hatching(120, 40, 5, "standup");

    expect(strokes.length).toBeGreaterThan(0);
    for (const {
      line: [x1, y1, x2, y2],
    } of strokes) {
      expect([within(x1, 120), within(x2, 120), within(y1, 40), within(y2, 40)]).toEqual([
        true,
        true,
        true,
        true,
      ]);
      expect(x2).toBeGreaterThan(x1);
      expect(y2).toBeLessThan(y1);
    }
  });

  it("leaves no part of the box further than `apart` from a stroke", () => {
    const apart = 5;
    const strokes = hatching(120, 40, apart, "standup");
    const nearest = (x: number, y: number) =>
      Math.min(...strokes.map(({ line }) => distanceTo(line, x, y)));

    for (let x = apart; x <= 120 - apart; x += 1) {
      for (let y = apart; y <= 40 - apart; y += 1) {
        expect(nearest(x, y)).toBeLessThanOrEqual(apart);
      }
    }
  });

  it("draws more strokes the closer together they are", () => {
    expect(hatching(120, 40, 3, "standup").length).toBeGreaterThan(
      hatching(120, 40, 6, "standup").length,
    );
  });

  it("draws the same strokes for the same seed, and others for another", () => {
    expect(hatching(120, 40, 5, "standup")).toEqual(hatching(120, 40, 5, "standup"));
    expect(hatching(120, 40, 5, "standup")).not.toEqual(hatching(120, 40, 5, "review"));
  });

  it("keeps clear of a box within it, such as around words", () => {
    const clear = { x: 0, y: 0, width: 60, height: 20 };
    const strokes = hatching(120, 40, 5, "standup", clear);
    const inside = (x: number, y: number) =>
      x > clear.x + 1e-6 && x < clear.width - 1e-6 && y > clear.y + 1e-6 && y < clear.height - 1e-6;

    expect(strokes.length).toBeGreaterThan(0);
    for (const {
      line: [x1, y1, x2, y2],
    } of strokes) {
      for (let step = 0; step <= 20; step++) {
        const along = step / 20;
        expect(inside(x1 + (x2 - x1) * along, y1 + (y2 - y1) * along)).toBe(false);
      }
    }
  });

  it("keeps the strokes that don't reach what it keeps clear of as they were", () => {
    const clear = { x: 0, y: 0, width: 60, height: 20 };
    const reaches = (line: Line) => distanceToBox(line, clear) < 1;
    const untouched = hatching(120, 40, 5, "standup").filter(({ line }) => !reaches(line));

    expect(untouched.length).toBeGreaterThan(0);
    expect(hatching(120, 40, 5, "standup", clear)).toEqual(expect.arrayContaining(untouched));
  });

  it("fades no stroke where it keeps nothing clear", () => {
    const fades = hatching(120, 40, 5, "standup").filter(
      ({ fadeStart, fadeEnd }) => fadeStart > 0 || fadeEnd > 0,
    );

    expect(fades).toEqual([]);
  });

  it("fades strokes out over about three times `apart` at the end that stops short of what it keeps clear of", () => {
    const apart = 5;
    const clear = { x: 0, y: 0, width: 60, height: 20 };
    const faded = hatching(120, 40, apart, "standup", clear).filter(
      ({ fadeStart, fadeEnd }) => fadeStart > 0 || fadeEnd > 0,
    );
    const away = (x: number, y: number) => distanceToBox([x, y, x, y], clear);

    expect(faded.length).toBeGreaterThan(0);
    for (const {
      line: [x1, y1, x2, y2],
      fadeStart,
      fadeEnd,
    } of faded) {
      const [fading, other] =
        fadeStart > 0 ? [away(x1, y1), away(x2, y2)] : [away(x2, y2), away(x1, y1)];
      expect(Math.min(fadeStart, fadeEnd)).toBe(0);
      expect(Math.max(fadeStart, fadeEnd)).toBeLessThanOrEqual(3 * apart);
      expect(fading).toBeLessThanOrEqual(0.4 * apart + 1e-6);
      expect(fading).toBeLessThan(other);
    }
  });

  it("draws nothing in a box without room, or without room between strokes", () => {
    expect(hatching(0, 40, 5, "standup")).toEqual([]);
    expect(hatching(120, 40, 0, "standup")).toEqual([]);
  });
});

function distanceTo([x1, y1, x2, y2]: Line, x: number, y: number): number {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const along = Math.min(Math.max(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy), 0), 1);
  return Math.hypot(x - (x1 + dx * along), y - (y1 + dy * along));
}

function distanceToBox(
  [x1, y1, x2, y2]: Line,
  box: { x: number; y: number; width: number; height: number },
): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (let step = 0; step <= 100; step++) {
    const [x, y] = [x1 + ((x2 - x1) * step) / 100, y1 + ((y2 - y1) * step) / 100];
    const dx = Math.max(box.x - x, 0, x - (box.x + box.width));
    const dy = Math.max(box.y - y, 0, y - (box.y + box.height));
    nearest = Math.min(nearest, Math.hypot(dx, dy));
  }
  return nearest;
}
