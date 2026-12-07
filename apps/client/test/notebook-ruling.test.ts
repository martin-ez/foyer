import { a4Portrait } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { notebookRuling } from "../src/page/notebook-ruling";

const page = a4Portrait;

function within(points: readonly { x: number; y: number }[]) {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

describe("notebookRuling", () => {
  it("prints nothing on a blank page", () => {
    expect(notebookRuling("blank", page)).toEqual({ lines: [], guides: [], margins: [] });
  });

  it("prints dots 18 points apart, short of the page's sides and foot, below room for a heading", () => {
    const dots = notebookRuling("dots", page).dots ?? [];
    const area = within(dots);

    expect(area).toEqual({ left: 36, right: 558, top: 96, bottom: 798 });
    expect(dots).toHaveLength(30 * 40);
    expect(dots.slice(0, 2)).toEqual([
      { x: 36, y: 96 },
      { x: 54, y: 96 },
    ]);
  });

  it("prints a grid of whole squares over the same area, as fainter rules", () => {
    const ruling = notebookRuling("grid", page);
    const ends = within(ruling.guides.flatMap(({ from, to }) => [from, to]));
    const across = ruling.guides.filter(({ from, to }) => from.y === to.y);
    const down = ruling.guides.filter(({ from, to }) => from.x === to.x);

    expect(ends).toEqual({ left: 36, right: 558, top: 96, bottom: 798 });
    expect(across).toHaveLength(40);
    expect(down).toHaveLength(30);
    expect(ruling.lines).toEqual([]);
    expect(ruling.dots).toBeUndefined();
  });

  it("prints lines 18 points apart across the page, short of its sides, below room for a heading", () => {
    const { guides } = notebookRuling("lines", page);

    expect(guides).toHaveLength(40);
    expect(guides[0]).toEqual({ from: { x: 36, y: 96 }, to: { x: page.width - 36, y: 96 } });
    expect(guides.at(-1)?.from.y).toBe(798);
  });
});
