import { guidesNamed, isPageGuides, pageGuides } from "@foyer/shared";
import { describe, expect, it } from "vitest";

describe("isPageGuides", () => {
  it("knows blank, dots, grid and lines", () => {
    expect(pageGuides).toEqual(["blank", "dots", "grid", "lines"]);
    for (const name of pageGuides) expect(isPageGuides(name)).toBe(true);
  });

  it("knows no other name, an empty one or one in another case", () => {
    expect(isPageGuides("")).toBe(false);
    expect(isPageGuides("squares")).toBe(false);
    expect(isPageGuides("Grid")).toBe(false);
  });
});

describe("guidesNamed", () => {
  it("draws a page with the guides it names", () => {
    for (const name of pageGuides) expect(guidesNamed(name)).toBe(name);
  });

  it("draws a page blank when its guides are a name it doesn't know, or none", () => {
    expect(guidesNamed("")).toBe("blank");
    expect(guidesNamed("hexagons")).toBe("blank");
  });
});
