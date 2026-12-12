import { describe, expect, it } from "vitest";
import { pageZoom } from "../src/design/tokens";
import {
  changesPaper,
  type PaperChange,
  paperWayOf,
  widthsBetweenPapers,
} from "../src/page/paper-change";

function change(gathers: boolean, opens: boolean): PaperChange {
  return { gathers, opens, gather: () => true, open: () => true };
}

describe("which way two fingers take a page at its fitted size", () => {
  it("gathers a page they pinch, and opens one they spread, where its view lets them", () => {
    expect(paperWayOf(change(true, true), 0.95)).toBe("gather");
    expect(paperWayOf(change(true, true), 1.05)).toBe("open");
  });

  it("zooms a page its view doesn't let them gather or open", () => {
    const day = change(true, false);
    expect(paperWayOf(day, 1.05)).toBe("zoom");
    const month = change(false, true);
    expect(paperWayOf(month, 0.95)).toBe("zoom");
  });

  it("decides nothing until the fingers have moved the page", () => {
    expect(paperWayOf(change(true, true), 1)).toBeNull();
  });
});

describe("how far a page goes between papers", () => {
  it("shrinks from its fitted width as it gathers, and grows from it as it opens", () => {
    expect(widthsBetweenPapers("gather", 600)).toEqual({
      smallest: 600 * pageZoom.gathered,
      largest: 600,
    });
    expect(widthsBetweenPapers("open", 600)).toEqual({
      smallest: 600,
      largest: 600 * pageZoom.opened,
    });
  });
});

describe("whether a page let go between papers moves to the other", () => {
  const fitted = 600;
  const gathered = fitted * pageZoom.gathered;
  const opened = fitted * pageZoom.opened;

  it("moves once past half the way, and springs back before it", () => {
    expect(changesPaper("gather", fitted, fitted - (fitted - gathered) * 0.6)).toBe(true);
    expect(changesPaper("gather", fitted, fitted - (fitted - gathered) * 0.4)).toBe(false);
    expect(changesPaper("open", fitted, fitted + (opened - fitted) * 0.6)).toBe(true);
    expect(changesPaper("open", fitted, fitted + (opened - fitted) * 0.4)).toBe(false);
  });

  it("stays when let go where it started", () => {
    expect(changesPaper("gather", fitted, fitted)).toBe(false);
    expect(changesPaper("open", fitted, fitted)).toBe(false);
  });

  it("moves when let go all the way there", () => {
    expect(changesPaper("gather", fitted, gathered)).toBe(true);
    expect(changesPaper("open", fitted, opened)).toBe(true);
  });
});
