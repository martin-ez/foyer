import { describe, expect, it } from "vitest";
import { struckLine } from "../src/design/tokens";
import { linesOfBoxes, linesThrough } from "../src/tasks/struck-lines";

const { beyond, rise } = struckLine;

describe("linesThrough", () => {
  it("draws a line through each line of a title, rising through its middle, past both ends", () => {
    const lines = linesThrough([
      { x: 0, y: 0, width: 120, height: 20 },
      { x: 0, y: 20, width: 48, height: 20 },
    ]);

    expect(lines).toEqual([
      [-beyond, 10 + rise, 120 + beyond, 10],
      [-beyond, 30 + rise, 48 + beyond, 30],
    ]);
  });

  it("starts where a line's words start", () => {
    expect(linesThrough([{ x: 16, y: 4, width: 50, height: 20 }])).toEqual([
      [16 - beyond, 14 + rise, 66 + beyond, 14],
    ]);
  });

  it("draws nothing through a line with nothing on it", () => {
    expect(linesThrough([{ x: 0, y: 0, width: 0, height: 20 }])).toEqual([]);
  });
});

describe("linesOfBoxes", () => {
  const text = { left: 100, top: 200, right: 300, bottom: 260 };

  it("gives each line of a text where it lies within the text", () => {
    const lines = linesOfBoxes(
      [
        { left: 100, top: 200, right: 290, bottom: 220 },
        { left: 100, top: 220, right: 160, bottom: 240 },
      ],
      text,
      1,
    );

    expect(lines).toEqual([
      { x: 0, y: 0, width: 190, height: 20 },
      { x: 0, y: 20, width: 60, height: 20 },
    ]);
  });

  it("joins the boxes of a line's parts, such as a time set apart before a title", () => {
    const lines = linesOfBoxes(
      [
        { left: 100, top: 202, right: 140, bottom: 218 },
        { left: 140, top: 200, right: 230, bottom: 220 },
      ],
      text,
      1,
    );

    expect(lines).toEqual([{ x: 0, y: 0, width: 130, height: 20 }]);
  });

  it("cuts a line off at the text's edges, where it's cut short", () => {
    const lines = linesOfBoxes([{ left: 100, top: 200, right: 420, bottom: 220 }], text, 1);

    expect(lines).toEqual([{ x: 0, y: 0, width: 200, height: 20 }]);
  });

  it("gives lines in the text's own points on a page zoomed in", () => {
    const lines = linesOfBoxes([{ left: 100, top: 200, right: 260, bottom: 240 }], text, 2);

    expect(lines).toEqual([{ x: 0, y: 0, width: 80, height: 20 }]);
  });

  it("lists lines top first, whatever order the boxes come in", () => {
    const lines = linesOfBoxes(
      [
        { left: 100, top: 220, right: 150, bottom: 240 },
        { left: 100, top: 200, right: 280, bottom: 220 },
      ],
      text,
      1,
    );

    expect(lines.map(({ y }) => y)).toEqual([0, 20]);
  });

  it("leaves out boxes with nothing in them or wholly outside the text", () => {
    const lines = linesOfBoxes(
      [
        { left: 120, top: 200, right: 120, bottom: 220 },
        { left: 310, top: 200, right: 340, bottom: 220 },
      ],
      text,
      1,
    );

    expect(lines).toEqual([]);
  });
});
