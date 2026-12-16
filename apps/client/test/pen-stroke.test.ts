import { timestampMs } from "@bufbuild/protobuf/wkt";
import { decodeSamples } from "@foyer/shared";
import { Input, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { describe, expect, it } from "vitest";
import { PenStroke, strokeOf } from "../src/ink/pen-stroke";
import type { PenPoint } from "../src/page/pen-sheet";

const drawnAt = Date.UTC(2026, 11, 16, 12);
const blue = 0x2255aa;

function point(x: number, time: number, tilt?: { altitude: number; azimuth: number }): PenPoint {
  return { x, y: x / 2, time, pressure: 0.5, ...tilt };
}

describe("a stroke a pen draws on the web", () => {
  it("records each point from the pen's touch down, as a stylus's stroke", () => {
    const stroke = new PenStroke(point(10, 1000), drawnAt, {
      tool: "pen",
      colour: blue,
      size: 1.4,
    });
    stroke.add([point(12, 1008), point(15, 1016)]);
    expect(stroke.drawn).toEqual({
      drawnAt,
      input: Input.STYLUS,
      tool: Tool.PEN,
      colour: blue,
      size: 1.4,
      x: [10, 12, 15],
      y: [5, 6, 7.5],
      time: [0, 8, 16],
      force: [0.5, 0.5, 0.5],
      altitude: [],
      azimuth: [],
    });
  });

  it("draws with the even line when it's chosen", () => {
    const stroke = new PenStroke(point(10, 0), drawnAt, {
      tool: "monoline",
      colour: blue,
      size: 1,
    });
    expect(stroke.drawn.tool).toBe(Tool.MONOLINE);
  });

  it("never goes back in time, and keeps pressure between none and all", () => {
    const stroke = new PenStroke(point(10, 1000), drawnAt, { tool: "pen", colour: blue, size: 1 });
    stroke.add([
      { ...point(11, 1010), pressure: 1.4 },
      { ...point(12, 1004), pressure: -0.2 },
    ]);
    expect(stroke.drawn.time).toEqual([0, 10, 10]);
    expect(stroke.drawn.force).toEqual([0.5, 1, 0]);
  });

  it("records the pen's tilt when it told it as it touched down", () => {
    const tilt = { altitude: 1, azimuth: 2 };
    const stroke = new PenStroke(point(10, 0, tilt), drawnAt, {
      tool: "pen",
      colour: blue,
      size: 1,
    });
    stroke.add([point(11, 8, { altitude: 1.2, azimuth: 2.5 }), point(12, 16)]);
    expect(stroke.drawn.altitude).toEqual([1, 1.2, 1.2]);
    expect(stroke.drawn.azimuth).toEqual([2, 2.5, 2.5]);
  });

  it("draws as the page draws a stroke, with the samples the household takes", () => {
    const tilt = { altitude: 1, azimuth: 2 };
    const pen = new PenStroke(point(10, 0, tilt), drawnAt, {
      tool: "pen",
      colour: blue,
      size: 1.4,
    });
    pen.add([point(14, 8, tilt)]);
    const stroke = strokeOf("drawing", "page", pen.drawn);
    expect(stroke).toMatchObject({
      id: "drawing",
      pageId: "page",
      input: Input.STYLUS,
      tool: Tool.PEN,
      colour: blue,
      size: 1.4,
    });
    expect(stroke.drawnAt && timestampMs(stroke.drawnAt)).toBe(drawnAt);
    const samples = decodeSamples(stroke.samples);
    expect(samples).toMatchObject({ x: [10, 14], y: [5, 7], time: [0, 8], force: [0.5, 0.5] });
    expect(samples.altitude?.map((value) => Number(value.toFixed(3)))).toEqual([1, 1]);
  });

  it("leaves out tilt the pen didn't tell", () => {
    const pen = new PenStroke(point(10, 0), drawnAt, { tool: "pen", colour: blue, size: 1 });
    const samples = decodeSamples(strokeOf("drawing", "page", pen.drawn).samples);
    expect(samples.altitude).toBeUndefined();
    expect(samples.azimuth).toBeUndefined();
  });
});
