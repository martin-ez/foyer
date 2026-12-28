import { type Blanket, blanketOf, nothingLaid, writeBlanket } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { boardOf } from "../src/puzzle/blanket/blanket-game";
import {
  type Box,
  cornerUnder,
  cutLines,
  layBlanket,
  middleOn,
  placeBeside,
  toLayOut,
} from "../src/puzzle/blanket/board-layout";
import { clothWords, squareWords, toGoWords, twistWords } from "../src/puzzle/blanket/board-words";
import { clothAt } from "../src/puzzle/blanket/cloth-fingers";
import { blanketOfDay, fittingCloths } from "../src/puzzle/blanket/kept-blanket";

const plain: Blanket = { size: 3, numbers: "110121011", cloths: ["a-", "a|"], twist: null };
const withCat: Blanket = {
  size: 3,
  numbers: "221221000",
  cloths: ["3-", "3-", "a|"],
  twist: { is: "cat", squares: [3, 4] },
};
const withScissors: Blanket = {
  size: 4,
  numbers: "1111000100000000",
  cloths: ["d-"],
  twist: { is: "scissors", long: "4|" },
};
const phone = { width: 378, height: 600 };
const desktop = { width: 1080, height: 700 };
const days = ["2027-01-02", "2027-01-04", "2027-01-08", "2027-01-09", "2027-01-19"];

const isWithin = (inner: Box, outer: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("where a blanket lies on its page", () => {
  it.each([
    ["under the board", phone, false],
    ["at its right", desktop, true],
  ])("has room for every cloth %s", (_, room, isWide) => {
    for (const blanket of days.map(blanketOf)) {
      const layout = layBlanket(toLayOut(blanket), room, { isWide });
      const { whole, scale, board } = layout;
      expect(whole.width * scale).toBeLessThanOrEqual(room.width);
      expect(whole.height * scale).toBeLessThanOrEqual(room.height);
      expect(isWithin(board, whole)).toBe(true);
      const { corners } = nothingLaid(blanket);
      for (const index of corners.keys()) {
        const { x, y, width, height } = placeBeside(layout, blanket, 0, index);
        const place = { x: x - width / 2, y: y - height / 2, width, height };
        expect(isWithin(place, whole)).toBe(true);
        expect(place.x >= board.x + board.width || place.y >= board.y + board.height).toBe(true);
      }
      for (const line of cutLines(layout)) expect(isWithin(line, whole)).toBe(true);
    }
  });

  it("is only the blanket once it's finished, as large as there's room for", () => {
    const lays = toLayOut(plain);
    const [made, finished] = [false, true].map((isFinished) =>
      layBlanket(lays, phone, { isFinished }),
    );
    expect(finished?.whole).toEqual(made?.finished);
    const width = (finished?.whole.width ?? 0) * (finished?.scale ?? 0);
    expect(width).toBeLessThanOrEqual(phone.width);
    expect(width).toBeGreaterThan(phone.width * 0.95);
  });

  it("has a line between each two squares of the long cloth", () => {
    const lines = cutLines(layBlanket(toLayOut(withScissors), phone));
    expect(lines.map(({ along }) => along)).toEqual([1, 2, 3]);
    expect(cutLines(layBlanket(toLayOut(plain), phone))).toEqual([]);
  });

  it("lays a held cloth on the nearest squares, and on none past the edge", () => {
    const layout = layBlanket(toLayOut(plain), phone);
    const at = (x: number, y: number) => cornerUnder(layout, plain, "a-", { x, y });
    const lies = middleOn(plain, "a-", 4);
    expect(at(lies.x, lies.y)).toEqual({ corner: 4, isOff: false });
    expect(at(lies.x - 40, lies.y - 40)).toEqual({ corner: 4, isOff: false });
    expect(at(lies.x - 60, lies.y)).toEqual({ corner: 3, isOff: false });
    expect(at(270, 200)).toEqual({ corner: null, isOff: false });
    expect(at(150, 330)).toEqual({ corner: null, isOff: true });
  });
});

describe("the cloth under a finger", () => {
  const layout = layBlanket(toLayOut(plain), phone);
  const under = (order: number[], point: { x: number; y: number }) => {
    const shown = { ...boardOf(plain, { corners: [0, 4], cut: 0 }), order };
    return clothAt({ blanket: plain, shown: { get: () => shown } as never }, layout, point);
  };

  it("is the last one laid where two overlap", () => {
    expect(under([0, 1], { x: 150, y: 150 })).toBe(1);
    expect(under([1, 0], { x: 150, y: 150 })).toBe(0);
    expect(under([1, 0], { x: 250, y: 250 })).toBe(1);
    expect(under([0, 1], { x: 250, y: 50 })).toBeNull();
  });

  it("is the one that waits beside the board there", () => {
    const shown = boardOf(plain, nothingLaid(plain));
    const game = { blanket: plain, shown: { get: () => shown } as never };
    const { x, y } = placeBeside(layout, plain, 0, 1);
    expect(clothAt(game, layout, { x, y })).toBe(1);
    expect(clothAt(game, layout, { x: 50, y: 50 })).toBeNull();
  });
});

describe("what screen readers hear of a blanket", () => {
  const bare = nothingLaid(plain);

  it("says each cloth's shape, and where it lies or is held", () => {
    expect(clothWords(plain, bare, 0, null)).toBe(
      "Cloth 1, 2 squares wide and 2 tall, beside the board",
    );
    const laid = { corners: [0, null], cut: 0 };
    expect(clothWords(plain, laid, 0, null)).toMatch(/, on row 1, column 1$/);
    const held = { index: 1, from: null, over: 1, cant: [1], isLetGo: false };
    expect(clothWords(plain, laid, 1, held)).toMatch(
      /, held over row 1, column 2, it doesn’t fit, 1 square is done already, and there’s no square under 1 of it$/,
    );
    expect(clothWords(plain, laid, 1, { ...held, over: 4, cant: [] })).toMatch(/, it fits$/);
  });

  it("says a shape for every cloth there is, none like another", () => {
    const shapes = new Map<string, string>();
    for (let day = 1; day <= 28; day++) {
      const blanket = blanketOf(`2027-02-${String(day).padStart(2, "0")}`);
      for (const [index, cloth] of blanket.cloths.entries()) {
        const words = clothWords(blanket, nothingLaid(blanket), index, null);
        shapes.set(cloth.charAt(0), words.replace(/^Cloth \d+, /, ""));
      }
    }
    expect(new Set(shapes.values()).size).toBe(shapes.size);
  });

  it("says that a part of the long cloth can be sewn back", () => {
    const cut = { corners: [null, null, null], cut: 3 };
    expect(clothWords(withScissors, cut, 1, null)).toBe(
      "Cloth 2, a strip of 3 squares across, beside the board, can be sewn back",
    );
    const laid = { corners: [null, 0, null], cut: 3 };
    expect(clothWords(withScissors, laid, 2, null)).not.toContain("sewn");
  });

  it("says each square's number and what's left of it, and nothing of what's under the cat", () => {
    const left = [1, 0, -1, null, null, 1, 0, 0, 0];
    const words = left.map((_, square) => squareWords(withCat, left, square));
    expect(words[0]).toBe("Row 1, column 1: 2, 1 still to come");
    expect(words[1]).toBe("Row 1, column 2: 2, done");
    expect(words[2]).toBe("Row 1, column 3: 1, too many cloths");
    expect(words[3]).toBe("Row 2, column 1: the cat is asleep here, so its number is unknown");
    expect(words[6]).toBe("Row 3, column 1: no square here");
  });

  it("says how much is left to do", () => {
    expect(toGoWords(plain, bare)).toBe("7 squares wait for more, 2 cloths left");
    expect(toGoWords(withScissors, nothingLaid(withScissors))).toBe(
      "5 squares wait for more, 1 cloth left and the long one to cut",
    );
    expect(toGoWords(withCat, { corners: [0, 3, 0], cut: 0 })).toBe(
      "No square with a number waits for more, no cloths left",
    );
  });
});

describe("a blanket kept on the device", () => {
  it("is read for the day it's of, and not for one of another kind", () => {
    for (const day of days) {
      const blanket = blanketOf(day);
      expect(blanketOfDay(writeBlanket(blanket), day)).toEqual(blanket);
    }
    const monday = writeBlanket(blanketOf("2027-01-04"));
    expect(blanketOfDay(monday, "2027-01-08")).toBeNull();
    expect(blanketOfDay(monday, "2027-01-05")).toBeNull();
  });

  it("goes on only from cloths that can lie on it", () => {
    const laid = { corners: [0, null], cut: 0 };
    expect(fittingCloths(plain, laid)).toEqual(laid);
    for (const kept of [null, {}, { corners: [2, null], cut: 0 }, { corners: [0], cut: 0 }]) {
      expect(fittingCloths(plain, kept)).toBeNull();
    }
  });
});

describe("each twist", () => {
  it("has a name of its own", () => {
    const names = Object.values(twistWords).map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
  });
});
