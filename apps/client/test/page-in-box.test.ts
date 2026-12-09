import { a4Portrait } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { boxesShownOn, pageAt, within } from "../src/page/page-in-box";

const tuesday = { pageId: "day:2026-11-17", box: { x: 280, y: 0, width: 270, height: 841.89 } };
const wednesday = { pageId: "day:2026-11-18", box: { x: 560, y: 0, width: 270, height: 841.89 } };

describe("within", () => {
  const { box } = tuesday;

  it("holds the points inside a box and on its edges", () => {
    expect(within(box, { x: 400, y: 300 })).toBe(true);
    expect(within(box, { x: 280, y: 0 })).toBe(true);
    expect(within(box, { x: 550, y: 841.89 })).toBe(true);
  });

  it("leaves out the points past any of its edges", () => {
    expect(within(box, { x: 279.99, y: 300 })).toBe(false);
    expect(within(box, { x: 550.01, y: 300 })).toBe(false);
    expect(within(box, { x: 400, y: -0.01 })).toBe(false);
    expect(within(box, { x: 400, y: 841.9 })).toBe(false);
  });
});

describe("pageAt", () => {
  it("finds the page of the box a point is within, with the point in that page's points", () => {
    expect(pageAt([tuesday, wednesday], { x: 600, y: 120 })).toEqual({
      page: wednesday,
      at: { x: 40, y: 120 },
    });
  });

  it("finds none for a point outside every box", () => {
    expect(pageAt([tuesday, wednesday], { x: 555, y: 120 })).toBe(null);
    expect(pageAt([tuesday, wednesday], { x: 400, y: 900 })).toBe(null);
  });
});

describe("boxesShownOn", () => {
  it("shows the page itself whole, and each other page in its box", () => {
    const boxes = boxesShownOn("week:2026-11-16", a4Portrait, [tuesday, wednesday]);
    expect(boxes.get("week:2026-11-16")).toEqual({ x: 0, y: 0, ...a4Portrait });
    expect(boxes.get(tuesday.pageId)).toEqual(tuesday.box);
    expect(boxes.get(wednesday.pageId)).toEqual(wednesday.box);
  });
});
