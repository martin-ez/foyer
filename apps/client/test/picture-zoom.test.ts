import { describe, expect, it } from "vitest";
import {
  doubleTapped,
  fittedIn,
  keptIn,
  unzoomed,
  zoomAbout,
  zoomStops,
} from "../src/page/picture-zoom";

const shown = { width: 800, height: 600 };

describe("a picture opened large", () => {
  it("shows as large as fits, keeping its shape", () => {
    expect(fittedIn({ width: 1920, height: 1440 }, { width: 1100, height: 660 })).toEqual({
      width: 880,
      height: 660,
    });
    expect(fittedIn({ width: 1440, height: 1920 }, { width: 360, height: 700 })).toEqual({
      width: 360,
      height: 480,
    });
  });

  it("zooms to its own pixels on a double tap, at least twice its size, and up to twice that", () => {
    expect(zoomStops({ width: 1920, height: 1440 }, { width: 320, height: 240 }, 2)).toEqual({
      own: 3,
      most: 6,
    });
    expect(zoomStops({ width: 1920, height: 1440 }, shown, 2)).toEqual({ own: 2, most: 4 });
  });

  it("keeps what's under a double tap there, and goes back with another", () => {
    const stops = { own: 2, most: 4 };
    const zoomed = doubleTapped(unzoomed, { x: 100, y: -50 }, shown, stops);

    expect(zoomed).toEqual({ scale: 2, x: -100, y: 50 });
    expect(doubleTapped(zoomed, { x: 0, y: 0 }, shown, stops)).toEqual(unzoomed);
  });

  it("moves no further than keeps the picture over the whole of its place", () => {
    expect(keptIn({ scale: 2, x: 900, y: -900 }, shown, 4)).toEqual({ scale: 2, x: 400, y: -300 });
    expect(keptIn({ scale: 0.5, x: 20, y: 20 }, shown, 4)).toEqual(unzoomed);
    expect(keptIn({ scale: 9, x: 0, y: 0 }, shown, 4)).toEqual({ scale: 4, x: 0, y: 0 });
  });

  it("zooms about a point between two fingers", () => {
    const zoomed = zoomAbout({ scale: 2, x: -100, y: 50 }, 3, { x: 100, y: -50 }, shown, 4);

    expect(zoomed).toEqual({ scale: 3, x: -200, y: 100 });
  });
});
