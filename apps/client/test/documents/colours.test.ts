import { describe, expect, it } from "vitest";
import { type Colours, coloursIn, type Hue, mixed } from "../../src/documents/design/colours";

const looks: [string, Colours][] = [
  ["light", coloursIn(false)],
  ["dark", coloursIn(true)],
];

describe("mixed", () => {
  it("mixes a share of one colour into another", () => {
    expect(mixed("#000000", "#FFFFFF", 0)).toBe("#000000");
    expect(mixed("#000000", "#FFFFFF", 1)).toBe("#ffffff");
    expect(mixed("#000000", "#C86432", 0.5)).toBe("#643219");
  });
});

describe.each(looks)("the colours in the %s", (_, colours) => {
  it.each(["paper", "card", "desk"] as const)("keep words easy to read on %s", (under) => {
    expect(contrast(colours.ink, colours[under])).toBeGreaterThan(7);
    expect(contrast(colours.label, colours[under])).toBeGreaterThan(4.5);
  });

  it("keep words on ink easy to read", () => {
    expect(contrast(colours.onInk, colours.ink)).toBeGreaterThan(7);
  });

  it("keep every mark easy to see on paper", () => {
    for (const hue of Object.keys(colours.hues) as Hue[]) {
      expect(contrast(colours.hues[hue].mark, colours.paper), hue).toBeGreaterThan(2.7);
    }
  });

  it("keep words easy to read on every level of a space, and on a link that's open", () => {
    for (const { clicked, levels } of Object.values(colours.hues)) {
      expect(contrast(colours.ink, clicked)).toBeGreaterThan(4.5);
      for (const under of levels) {
        expect(contrast(colours.ink, under)).toBeGreaterThan(7);
        expect(contrast(colours.label, under)).toBeGreaterThan(4.5);
      }
    }
  });

  it("make what's open in a panel stronger than the panel", () => {
    for (const { own, panel, open } of Object.values(colours.hues)) {
      expect(contrast(own, open)).toBeLessThan(contrast(own, panel));
    }
  });
});

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [one, other].map(brightness).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function brightness(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const share = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
