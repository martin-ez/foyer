import { describe, expect, it } from "vitest";
import { type LaidOutLine, landingAmong, partedLines } from "../src/text/lifted-lines";
import type { Line, LineRules } from "../src/text/lines";

const rules: LineRules = {
  kinds: ["paragraph", "heading1", "bulleted"],
  deepest: (kind) => (kind === "bulleted" ? 3 : 0),
  after: (kind) => kind,
  fits: () => true,
  newId: () => "new",
};

function bullets(...depths: number[]): Line[] {
  return depths.map((depth, index) => ({
    id: `l${index + 1}`,
    kind: "bulleted",
    depth,
    text: `Line ${index + 1}`,
  }));
}

function rows(count: number, height = 20): LaidOutLine[] {
  return Array.from({ length: count }, (_, index) => ({
    top: index * height,
    bottom: (index + 1) * height,
  }));
}

describe("landingAmong", () => {
  const lines = bullets(0, 0, 1, 0);
  const laidOut = rows(4);

  it("lands where it lay until it has moved past the middle of a line beside it", () => {
    expect(landingAmong(lines, rules, laidOut, "l2", { x: 0, y: 0 }, 30)).toEqual({
      to: 1,
      depth: 0,
    });
    expect(landingAmong(lines, rules, laidOut, "l2", { x: 0, y: 9 }, 30)).toEqual({
      to: 1,
      depth: 0,
    });
    expect(landingAmong(lines, rules, laidOut, "l2", { x: 0, y: -9 }, 30)).toEqual({
      to: 1,
      depth: 0,
    });
  });

  it("moves past each line whose middle it passes, with what's under it", () => {
    expect(landingAmong(lines, rules, laidOut, "l2", { x: 0, y: 11 }, 30)).toEqual({
      to: 2,
      depth: 0,
    });
    expect(landingAmong(lines, rules, laidOut, "l2", { x: 0, y: -11 }, 30)).toEqual({
      to: 0,
      depth: 0,
    });
  });

  it("steps in as far as it's moved along, within the steps it can take there", () => {
    expect(landingAmong(lines, rules, laidOut, "l4", { x: 31, y: 0 }, 30)).toEqual({
      to: 3,
      depth: 1,
    });
    expect(landingAmong(lines, rules, laidOut, "l4", { x: 200, y: 0 }, 30)).toEqual({
      to: 3,
      depth: 2,
    });
    expect(landingAmong(lines, rules, laidOut, "l3", { x: -100, y: 0 }, 30)).toEqual({
      to: 2,
      depth: 0,
    });
  });

  it("gives way to the nearest gap it can land in", () => {
    const withHeading: Line[] = [
      ...bullets(0, 1),
      { id: "h", kind: "heading1", depth: 0, text: "Plans" },
    ];
    expect(landingAmong(withHeading, rules, rows(3), "h", { x: 0, y: -11 }, 30)).toEqual({
      to: 2,
      depth: 0,
    });
    expect(landingAmong(withHeading, rules, rows(3), "h", { x: 0, y: -31 }, 30)).toEqual({
      to: 0,
      depth: 0,
    });
  });

  it("says nothing of a line that isn't there", () => {
    expect(landingAmong(lines, rules, laidOut, "l9", { x: 0, y: 0 }, 30)).toBeNull();
  });
});

describe("partedLines", () => {
  const laidOut = rows(5);
  const lifted = { first: 1, end: 3 };

  it("closes the lines up behind what's lifted and parts them where it lands", () => {
    expect(partedLines(laidOut, lifted, { to: 2, depth: 0 })).toEqual({
      shifts: [0, 0, 0, -40, 0],
      lands: 20,
    });
    expect(partedLines(laidOut, lifted, { to: 0, depth: 0 })).toEqual({
      shifts: [40, 0, 0, 0, 0],
      lands: -20,
    });
  });

  it("leaves every line where it was when it lands where it lay", () => {
    expect(partedLines(laidOut, lifted, { to: 1, depth: 0 })).toEqual({
      shifts: [0, 0, 0, 0, 0],
      lands: 0,
    });
  });

  it("lands after the last line", () => {
    expect(partedLines(laidOut, lifted, { to: 3, depth: 0 })).toEqual({
      shifts: [0, 0, 0, -40, -40],
      lands: 40,
    });
  });

  it("only closes the lines up when it lands elsewhere", () => {
    for (const land of ["away", "nowhere"] as const) {
      expect(partedLines(laidOut, lifted, land)).toEqual({
        shifts: [0, 0, 0, -40, -40],
        lands: null,
      });
    }
  });
});
