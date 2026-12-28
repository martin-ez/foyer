import { describe, expect, it } from "vitest";
import { beside } from "../src/design/tokens";
import { holdCards, wideLayout } from "../src/frame/columns";
import type { Step, Trail } from "../src/frame/trail";

const place = (id: string): Step => ({ id, way: "place" });
const rows = (...ids: string[]): Step[] => ids.map((id) => ({ id, way: "row" }));
const besidePages = { ...beside, top: beside.edge, bottom: beside.edge };

const isWhole = (id: string) => id === "yarn";
const layoutOf = (trail: Trail, width: number) => wideLayout(trail, width, besidePages, isWhole);

describe("wideLayout", () => {
  it.each([
    [700, 2],
    [1279, 2],
    [1280, 3],
  ])("shows, in a window %d wide, up to %d pages", (width, count) => {
    const { columns, first } = layoutOf([place("xmas"), ...rows("menu", "goose", "tin")], width);
    expect(columns).toHaveLength(count);
    expect(first).toBe(4 - count);
  });

  it("gives a page that is whole the width beside the menu, with no page above it in sight", () => {
    const trail: Trail = [place("habits"), ...rows("puzzle", "yarn")];
    for (const width of [820, 1440]) {
      const { columns, blocks, first } = layoutOf(trail, width);
      expect(first).toBe(2);
      expect(blocks).toEqual([]);
      expect(columns).toHaveLength(1);
      expect((columns[0]?.left ?? 0) + (columns[0]?.width ?? 0)).toBe(width - beside.edge);
    }
    expect(layoutOf(trail, 1440).menu).toBe("names");
  });

  it("names the places and the spaces until three pages need the room", () => {
    const [menu, goose] = rows("menu", "goose") as [Step, Step];
    expect(layoutOf([place("xmas"), menu], 1440).menu).toBe("names");
    expect(layoutOf([place("xmas"), menu, goose], 1440).menu).toBe("pictures");
    expect(layoutOf([place("xmas")], 1279).menu).toBe("pictures");
  });

  it("stacks the levels that don't fit at the left, but never the space's own", () => {
    const { blocks, blocksLeft, columns } = layoutOf(
      [place("xmas"), ...rows("menu", "goose", "tin", "shelf")],
      1194,
    );
    expect(blocks).toEqual([
      { index: 1, id: "menu" },
      { index: 2, id: "goose" },
    ]);
    expect(columns[0]?.left).toBeGreaterThan(blocksLeft);
    expect(layoutOf([place("xmas"), ...rows("menu", "goose")], 1194).blocks).toEqual([]);
  });

  it("shares the window between the pages, to its edge", () => {
    const { columns } = layoutOf([place("xmas"), ...rows("menu", "goose")], 1440);
    const widths = columns.map(({ width }) => width);
    const last = columns.at(-1);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    expect((last?.left ?? 0) + (last?.width ?? 0)).toBe(1440 - beside.edge);
  });

  it.each<[string, Trail]>([
    ["two pages", [place("xmas"), ...rows("menu")]],
    ["three pages", [place("xmas"), ...rows("menu", "goose")]],
    ["the calendar and a day", [place("calendar"), ...rows("2026-12-21")]],
  ])("stands %s on whole points, always the same gap apart", (_, trail) => {
    for (let width = 1280; width < 1300; width++) {
      const { columns } = layoutOf(trail, width);
      const gaps = columns.slice(1).map(({ left }, index) => {
        const before = columns[index];
        return left - (before?.left ?? 0) - (before?.width ?? 0);
      });
      expect(columns.flatMap(({ left, width }) => [left, width]).every(Number.isInteger)).toBe(
        true,
      );
      expect(new Set(gaps)).toEqual(new Set([beside.gap]));
    }
  });

  it("stands a page that a link opened further apart", () => {
    const between = (way: Step["way"]) => {
      const [first, second] = layoutOf([place("xmas"), { id: "manual", way }], 1194).columns;
      return (second?.left ?? 0) - (first?.left ?? 0) - (first?.width ?? 0);
    };
    expect(between("link")).toBeGreaterThan(between("row"));
  });

  it("gives the calendar more room than what's open beside it", () => {
    const day: Step = { id: "2026-12-21", way: "row" };
    const [month, beside] = layoutOf([place("calendar"), day], 1440).columns;
    expect(month?.width).toBeGreaterThan(beside?.width ?? 0);
  });
});

describe("holdCards", () => {
  const holdsAt = (width: number, textScale: number, ...open: string[]) => {
    const grown = Object.entries(besidePages).map(([name, size]) => [name, size * textScale]);
    const inText = Object.fromEntries(grown) as typeof besidePages;
    const trail: Trail = [place("xmas"), ...rows(...open)];
    return holdCards(wideLayout(trail, width, inText, isWhole).columns, inText);
  };

  it("has room for a card in the narrowest columns there are, in text of the usual size", () => {
    for (const width of [700, 1280]) {
      expect(holdsAt(width, 1, "menu", "goose", "tin")).toBe(true);
    }
  });

  it("has room in the largest text only where the window is wide", () => {
    expect(holdsAt(700, 2, "menu")).toBe(false);
    expect(holdsAt(834, 2, "menu")).toBe(false);
    expect(holdsAt(1180, 2, "menu")).toBe(true);
  });
});
