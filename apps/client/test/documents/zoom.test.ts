import { describe, expect, it } from "vitest";
import {
  fitted,
  keptIn,
  mostOf,
  unzoomed,
  type Zoom,
  zoomedTo,
} from "../../src/documents/pictures/zoom";

const bounds = {
  shown: { width: 400, height: 300 },
  room: { width: 400, height: 600 },
  most: 4,
};
const middle = { x: 0, y: 0 };

describe("fitted", () => {
  it("shows all of a picture, as large as there's room for", () => {
    const room = { width: 400, height: 600 };
    expect(fitted({ width: 1600, height: 1200 }, room)).toEqual({ width: 400, height: 300 });
    expect(fitted({ width: 600, height: 1800 }, room)).toEqual({ width: 200, height: 600 });
  });

  it("never enlarges a small one", () => {
    const small = { width: 200, height: 100 };
    expect(fitted(small, { width: 400, height: 600 })).toEqual(small);
  });
});

describe("mostOf", () => {
  it("lets a picture grow to its own pixels, and three times at least", () => {
    const shown = { width: 400, height: 300 };
    expect(mostOf({ width: 1920, height: 1440 }, shown)).toBe(4.8);
    expect(mostOf(shown, shown)).toBe(3);
  });
});

describe("zoomedTo", () => {
  const seenAt = ({ scale, x, y }: Zoom, point: { x: number; y: number }) => ({
    x: x + point.x * scale,
    y: y + point.y * scale,
  });

  it("keeps what's between the fingers there, and follows them", () => {
    const pinched = { x: 100, y: 50 };
    const zoom = zoomedTo(unzoomed, 3, pinched, pinched, bounds);
    expect(seenAt(zoom, pinched)).toEqual(pinched);

    const moved = { x: 120, y: 60 };
    expect(seenAt(zoomedTo(unzoomed, 3, pinched, moved, bounds), pinched)).toEqual(moved);
  });

  it("stops at the picture's usual size and at the most it can grow", () => {
    expect(zoomedTo(unzoomed, 0.4, middle, middle, bounds)).toEqual(unzoomed);
    expect(zoomedTo(unzoomed, 9, middle, middle, bounds).scale).toBe(4);
  });
});

describe("keptIn", () => {
  it("never leaves room empty that the picture could fill", () => {
    expect(keptIn({ scale: 2, x: 900, y: 0 }, bounds)).toEqual({ scale: 2, x: 200, y: 0 });
    expect(keptIn({ scale: 4, x: 0, y: -900 }, bounds)).toEqual({ scale: 4, x: 0, y: -300 });
  });

  it("keeps a picture in the middle where it's smaller than the room", () => {
    expect(keptIn({ scale: 1.5, x: 0, y: 80 }, bounds)).toEqual({ scale: 1.5, x: 0, y: 0 });
  });
});
