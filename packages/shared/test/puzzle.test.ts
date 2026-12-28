import { describe, expect, it } from "vitest";
import {
  heldSquare,
  isHeld,
  linesWith,
  type Puzzle,
  readPuzzle,
  type Slide,
  squaresAfter,
  untangledProblem,
  withSlide,
  writePuzzle,
  yarnOn,
} from "../src/puzzle";

const row = (line: number, by: number): Slide => ({ axis: "row", line, by });
const column = (line: number, by: number): Slide => ({ axis: "column", line, by });

const plain = readPuzzle('{"n":3,"e":"><AB><BA><CC","s":"010011211"}');
const small = (edge: string, squares: string, twist: Puzzle["twist"] = null): Puzzle => ({
  size: 2,
  edge,
  squares,
  twist,
});

describe("sliding", () => {
  const board = readPuzzle('{"n":3,"e":"><AB><BA><CC","s":"012120201"}');

  it("moves a row to the right, and what goes off comes back on the other side", () => {
    expect(squaresAfter(board, [row(0, 1)])).toBe("201120201");
    expect(squaresAfter(board, [row(0, 2)])).toBe("120120201");
  });

  it("moves a column down, and what goes off comes back at the top", () => {
    expect(squaresAfter(board, [column(0, 1)])).toBe("212020101");
  });

  it("moves two tied rows or columns as one, whichever slides", () => {
    const tied = { ...board, twist: { is: "tied", axis: "row", first: 1 } } as const;
    expect(squaresAfter(tied, [row(1, 1)])).toBe("012012120");
    expect(squaresAfter(tied, [row(2, 1)])).toBe("012012120");
    expect(squaresAfter(tied, [row(0, 1)])).toBe("201120201");
    expect(linesWith(tied, "row", 2)).toEqual([1, 2]);
    expect(linesWith(tied, "column", 2)).toEqual([2]);
  });

  it("holds the row and the column of the pin still", () => {
    const pinned = { ...board, twist: { is: "pin", square: 5 } } as const;
    expect(heldSquare(pinned, 7)).toBe(5);
    expect(isHeld(pinned, 0, "row", 1)).toBe(true);
    expect(isHeld(pinned, 0, "column", 2)).toBe(true);
    expect(isHeld(pinned, 0, "row", 2)).toBe(false);
  });

  it("holds the row and the column of the cat, which walks on with each slide", () => {
    const cat = { ...board, twist: { is: "cat", walk: [0, 1, 4, 3] } } as const;
    expect([0, 1, 2, 3, 4].map((slides) => heldSquare(cat, slides))).toEqual([0, 1, 4, 3, 0]);
    expect(isHeld(cat, 0, "column", 0)).toBe(true);
    expect(isHeld(cat, 1, "column", 0)).toBe(false);
  });

  it("holds nothing without the pin or the cat", () => {
    expect(heldSquare(board, 0)).toBeNull();
    expect(isHeld(board, 0, "row", 0)).toBe(false);
  });
});

describe("counting slides", () => {
  const after = (puzzle: Puzzle, ...slides: Slide[]) =>
    slides.reduce<Slide[]>((made, slide) => withSlide(puzzle, made, slide), []);

  it("counts a slide each time another line moves", () => {
    expect(after(plain, row(0, 1), column(0, 1), row(0, 1))).toHaveLength(3);
    expect(after(plain, row(0, 1), row(1, 1))).toHaveLength(2);
  });

  it("changes the last slide when the same line slides again", () => {
    expect(after(plain, column(0, 1), row(0, 1), row(0, 1))).toEqual([column(0, 1), row(0, 2)]);
  });

  it("takes the last slide back when the same line returns to its place", () => {
    expect(after(plain, column(0, 1), row(0, 1), row(0, 2))).toEqual([column(0, 1)]);
  });

  it("counts either of two tied lines as the same one", () => {
    const tied = { ...plain, twist: { is: "tied", axis: "row", first: 0 } } as const;
    expect(after(tied, row(0, 1), row(1, 1))).toEqual([row(0, 2)]);
  });

  it("counts every slide with the cat, and undoes them one by one as it walks back", () => {
    const cat = { ...plain, twist: { is: "cat", walk: [0, 1, 4, 3] } } as const;
    const slides = after(cat, row(2, 1), row(2, 2), row(2, 1));
    expect(slides).toHaveLength(3);
    const undone = slides.slice(0, -1);
    expect(squaresAfter(cat, undone)).toBe(cat.squares);
    expect(heldSquare(cat, undone.length)).toBe(4);
  });
});

describe("following the yarn", () => {
  it("gives each piece the yarn that goes through it, and leaves loose yarn without one", () => {
    const board = small("><AB><BA", "1200");
    const { pieces, loops, isSolved } = yarnOn(board, board.squares);
    expect(pieces).toEqual([
      [0, null],
      [0, null],
      [null, 1],
      [null, 1],
    ]);
    expect([...loops]).toEqual([
      [0, 0],
      [4, null],
    ]);
    expect(isSolved).toBe(true);
  });

  it("follows the squares as they slide", () => {
    const board = small("><AABB><", "1202");
    expect(yarnOn(board, board.squares).isSolved).toBe(false);
    expect(yarnOn(board, squaresAfter(board, [row(0, 1)])).isSolved).toBe(true);
  });

  it("marks where two colours cross, and doesn't solve the board while they do", () => {
    const board = small("AABB><><", "0000");
    const { crossed, isSolved } = yarnOn(board, board.squares);
    expect([...crossed]).toEqual([0, 1, 2, 3]);
    expect(isSolved).toBe(false);
  });

  it("lets a yarn cross itself, and loose yarn", () => {
    const itself = small("ABBA><><", "0200");
    const loose = small("ABBA><><", "0201");
    for (const board of [itself, loose]) {
      const { crossed, isSolved } = yarnOn(board, board.squares);
      expect(crossed.size).toBe(0);
      expect(isSolved).toBe(true);
    }
  });

  it("gives a yarn that ends at the wrong button each button's colour for half of its way", () => {
    const board = small("AB><AB><", "0000");
    const { pieces, isSolved } = yarnOn(board, board.squares);
    expect(pieces.map(([down]) => down)).toEqual([0, 1, 1, 0]);
    expect(isSolved).toBe(false);
  });
});

describe("what a twist asks", () => {
  const solvedBy = (puzzle: Puzzle, ...slides: Slide[]) =>
    yarnOn(puzzle, squaresAfter(puzzle, slides)).isSolved;

  it("asks for yarn of a bead's colour through its square", () => {
    const board = readPuzzle('{"n":3,"e":"><><><><AABB","s":"121211002","beads":[[3,0],[4,1]]}');
    expect(solvedBy(board, row(1, 1))).toBe(true);
    const others = { is: "beads", beads: [{ square: 8, yarn: 2 }] } as const;
    expect(solvedBy({ ...board, twist: others }, row(1, 1))).toBe(false);
  });

  it("asks for no loose yarn at the end", () => {
    const board = readPuzzle('{"n":3,"e":"><><><BB><AA","s":"211220012","loose":1}');
    expect(solvedBy(board, row(0, 1))).toBe(true);
    const looseLeft = readPuzzle('{"n":2,"e":"><AABB><","s":"1202"}');
    expect(solvedBy(looseLeft, row(0, 1))).toBe(true);
    expect(solvedBy({ ...looseLeft, twist: { is: "loose" } }, row(0, 1))).toBe(false);
  });
});

describe("the written form", () => {
  it.each([
    '{"n":3,"e":"><AB><BA><CC","s":"010011211"}',
    '{"n":3,"e":"BB><CAA><><C","s":"001002122","pin":0}',
    '{"n":3,"e":"><><CCB><BAA","s":"202001202","loose":1}',
    '{"n":4,"e":"><><><CAB><BA><C","s":"0111022220021222","tied":[0,1]}',
    '{"n":4,"e":"CB><BC><A><><A><","s":"0221021220100022","cat":[8,9,13,12]}',
    '{"n":4,"e":"><AAB><C><><><CB","s":"1101012022011121","beads":[[3,0],[2,1]]}',
  ])("reads and writes %s", (written) => {
    expect(writePuzzle(readPuzzle(written))).toBe(written);
  });
});

describe("an untangled board", () => {
  it("has 9 or 16 squares, and at least three slides", () => {
    expect(untangledProblem({ squares: "012012012", slides: 3 })).toBeNull();
    expect(untangledProblem({ squares: "0120120120120120", slides: 40 })).toBeNull();
    expect(untangledProblem({ squares: "012012012", slides: 2 })).not.toBeNull();
    expect(untangledProblem({ squares: "0120120120", slides: 3 })).not.toBeNull();
    expect(untangledProblem({ squares: "012012013", slides: 3 })).not.toBeNull();
    expect(untangledProblem({ squares: "", slides: 3 })).not.toBeNull();
  });
});
