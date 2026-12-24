import { describe, expect, it, vi } from "vitest";
import { ScreenEdges } from "../../../src/documents/calendar/screen-edges";

vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const [leftEdge, middle, rightEdge] = [4, 400, 830];
const moment = 40;
const long = 200;

const heldAt = (edges: ScreenEdges, x: number, frames: number) =>
  Array.from({ length: frames }, () => edges.past(x)).filter((by) => by !== 0);

describe("something held at the screen's edges", () => {
  it.each([
    ["right", rightEdge, 1],
    ["left", leftEdge, -1],
  ])("goes on past the %s one once it rested there", (_, x, by) => {
    const edges = new ScreenEdges();

    expect(edges.past(x)).toBe(0);
    expect(heldAt(edges, x, moment)).toEqual([by]);
  });

  it("goes on again for as long as it stays there", () => {
    expect(heldAt(new ScreenEdges(), rightEdge, long).length).toBeGreaterThan(1);
  });

  it("goes nowhere from the middle, or when it only passes by an edge", () => {
    const edges = new ScreenEdges();
    const passing = Array.from({ length: long }, (_, frame) => (frame % 5 ? rightEdge : middle));

    expect(heldAt(edges, middle, long)).toEqual([]);
    expect(passing.map((x) => edges.past(x)).every((by) => by === 0)).toBe(true);
  });
});
