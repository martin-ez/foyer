import { describe, expect, it } from "vitest";
import { averageOver, channelsOf, hslOf, rgbFrom } from "../../src/documents/design/hues";

describe("hslOf", () => {
  it("knows a colour's hue, saturation and lightness, which rgbFrom turns back into it", () => {
    expect(hslOf("#FF0000")).toEqual([0, 1, 0.5]);
    expect(hslOf("#808080")[1]).toBe(0);
    for (const colour of ["#A8434A", "#6F9A64", "#2F7E7E", "#C96F3B"]) {
      const channels = channelsOf(colour);
      rgbFrom(...hslOf(colour)).forEach((channel, at) => {
        expect(channel).toBeCloseTo(channels[at] ?? Number.NaN);
      });
    }
  });
});

describe("averageOver", () => {
  const clear = [0, 0, 0, 0];
  const red = [255, 0, 0, 255];
  const halfRed = [128, 0, 0, 128];

  it("is the paper's where nothing is painted", () => {
    expect(averageOver("#FBF8F1", Uint8Array.from([clear, clear].flat()))).toBe("#fbf8f1");
  });

  it("is the average of the row, with the paper through thin paint", () => {
    expect(averageOver("#FFFFFF", Uint8Array.from([red, red].flat()))).toBe("#ff0000");
    expect(averageOver("#FFFFFF", Uint8Array.from([red, clear].flat()))).toBe("#ff8080");
    expect(averageOver("#000000", Uint8Array.from(halfRed))).toBe("#800000");
  });
});
