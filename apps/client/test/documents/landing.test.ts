import { describe, expect, it } from "vitest";
import { type LaidRow, placeFor } from "../../src/documents/moving/landing";

const rows = layOut(["heading"], ["goose", "item"], ["neck", "in goose"], ["butcher"]);

const one = { wereInside: false, hasHeading: false };

describe("where held rows land", () => {
  it("is between the rows whose middles the finger is between", () => {
    expect(at(10)).toEqual({ parentId: "page", after: null, isInside: false, y: 0 });
    expect(at(30)).toMatchObject({ parentId: "page", after: "heading", y: 40 });
    expect(at(190)).toMatchObject({ parentId: "page", after: "butcher", y: 160 });
  });

  it("is inside the item above once the finger goes far enough to the right", () => {
    const list = layOut(["goose", "item"], ["butcher"]);
    expect(at(30, 10, list)).toMatchObject({ parentId: "page", after: "goose" });
    expect(at(30, 30, list)).toMatchObject({ parentId: "goose", after: "last", isInside: true });
    expect(at(70, 30, list)).toMatchObject({ parentId: "page", after: "butcher" });
  });

  it("is inside an item, between it and what shows in it", () => {
    expect(at(70)).toMatchObject({ parentId: "goose", after: null, isInside: true, y: 80 });
  });

  it("is after an item, or after the last row in it, by how far the finger went aside", () => {
    expect(at(110)).toMatchObject({ parentId: "page", after: "goose", y: 120 });
    expect(at(110, 30)).toMatchObject({ parentId: "goose", after: "neck", y: 120 });
    const wasInside = { wereInside: true, hasHeading: false };
    expect(at(110, 0, rows, wasInside)).toMatchObject({ parentId: "goose", after: "neck" });
    expect(at(110, -30, rows, wasInside)).toMatchObject({ parentId: "page", after: "goose" });
  });

  it("is never inside an item for a heading", () => {
    const heading = { wereInside: false, hasHeading: true };
    expect(at(70, 80, rows, heading)).toBeNull();
    expect(at(110, 80, rows, heading)).toMatchObject({ parentId: "page", after: "goose" });
  });

  it("is nowhere above a list's own heading, and right under it at the list's start", () => {
    const [heading, ...others] = layOut(["income"], ["salary"]);
    const list = heading ? [{ ...heading, stays: true }, ...others] : [];
    expect(at(10, 0, list)).toBeNull();
    expect(at(30, 0, list)).toMatchObject({ parentId: "page", after: "income", y: 40 });
  });

  it("is the start of a page with nothing else on it", () => {
    expect(at(25, 0, [])).toEqual({ parentId: "page", after: null, isInside: false, y: 25 });
  });
});

function at(y: number, across = 0, list = rows, held = one) {
  return placeFor("page", list, { y, across }, held, () => "last");
}

function layOut(...all: [id: string, kind?: string][]): LaidRow[] {
  return all.map(([id, kind], index) => ({
    id,
    parentId: kind?.startsWith("in ") ? kind.slice(3) : "page",
    isItem: kind === "item",
    top: index * 40,
    bottom: index * 40 + 40,
  }));
}
