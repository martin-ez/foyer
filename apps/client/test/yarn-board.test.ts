import { type Puzzle, readPuzzle, squaresAfter, yarnOn } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { edgeAt, layBoard, placeOfSquare, squareUnder } from "../src/puzzle/yarn/board-layout";
import { solvedWords, squareWords, twistWords } from "../src/puzzle/yarn/board-words";

const plain = readPuzzle('{"n":3,"e":"><AB><BA><CC","s":"010011211"}');

const saysOf = (puzzle: Puzzle, square: number, count = 0) =>
  squareWords(puzzle, { squares: puzzle.squares, count }, yarnOn(puzzle, puzzle.squares), square);

describe("what a screen reader hears of a square", () => {
  it("says where it is, how its yarn lies and which buttons are beside it", () => {
    const words = Array.from({ length: 9 }, (_, square) => saysOf(plain, square));
    expect(words[0]).toMatch(/^Row 1, column 1: a crossing, .+ yarn down and .+ yarn across/);
    expect(words[1]).toMatch(
      /^Row 1, column 2: two curves, .+ at the top left and .+ bottom right/,
    );
    expect(words[6]).toMatch(
      /^Row 3, column 1: two curves, .+ at the top right and .+ bottom left/,
    );
    expect(words[2]).toContain("berry button above");
    expect(words.join().match(/ button /g)).toHaveLength(6);
    expect(words.join()).not.toContain("held");
  });

  it("says where two colours cross", () => {
    const { crossed } = yarnOn(plain, plain.squares);
    for (let square = 0; square < 9; square++) {
      expect(saysOf(plain, square).includes("two colours cross")).toBe(crossed.has(square));
    }
  });

  it("says what the pin holds", () => {
    const pinned = readPuzzle('{"n":3,"e":"BB><CAA><><C","s":"001002122","pin":3}');
    expect(saysOf(pinned, 3)).toMatch(/, pinned, held still$/);
    expect(saysOf(pinned, 0)).toMatch(/, held still$/);
    expect(saysOf(pinned, 0)).not.toContain("pinned");
    expect(saysOf(pinned, 1)).not.toContain("held");
  });

  it("says where the cat is, and where it goes next", () => {
    const cat = readPuzzle('{"n":3,"e":"CC><B><><AAB","s":"100022122","cat":[6,3,4,7]}');
    expect(saysOf(cat, 6)).toMatch(/, the cat is here, held still$/);
    expect(saysOf(cat, 3)).toMatch(/, the cat goes here next, held still$/);
    expect(saysOf(cat, 3, 1)).toContain("the cat is here");
  });

  it("says what's tied together", () => {
    const tied = readPuzzle('{"n":3,"e":"><CC><B><BAA","s":"110200010","tied":[1,0]}');
    expect(saysOf(tied, 4)).toMatch(/, tied to the column beside it$/);
    expect(saysOf(tied, 5)).not.toContain("tied");
  });

  it("says what a bead needs until yarn of its colour goes through it", () => {
    const squares = squaresAfter(plain, [
      { axis: "row", line: 1, by: 2 },
      { axis: "row", line: 2, by: 1 },
      { axis: "column", line: 2, by: 1 },
    ]);
    const [yarn = null] = yarnOn(plain, squares).pieces[2] ?? [];
    if (yarn === null) throw new Error("There's no yarn there");
    const beaded = (of: 0 | 1 | 2): Puzzle => ({
      ...plain,
      squares,
      twist: { is: "beads", beads: [{ square: 2, yarn: of }] },
    });
    const missing = ([0, 1, 2] as const).find(
      (each) => !yarnOn(plain, squares).pieces[2]?.includes(each),
    );
    expect(saysOf(beaded(yarn), 2)).toMatch(/ bead threaded$/);
    expect(saysOf(beaded(missing ?? 0), 2)).toMatch(/, needs .+ yarn for its bead$/);
  });
});

describe("what the page says", () => {
  it("counts the slides once it's solved", () => {
    expect(solvedWords(3, 3)).toBe("Untangled in 3 slides, the fewest possible");
    expect(solvedWords(8, 3)).toBe("Untangled in 8 slides");
  });

  it("has a name for every twist", () => {
    const names = Object.values(twistWords).map(({ name }) => name);
    expect(new Set(names).size).toBe(5);
  });
});

describe("a board as it's laid out", () => {
  it.each([
    [3, 378],
    [4, 378],
    [4, 104],
  ])("has room for %d squares and the yarn around them within %d points", (size, width) => {
    const layout = layBoard({ size }, { width, height: 2 * width });
    expect(layout.width).toBeLessThanOrEqual(width);
    expect(layout.width).toBe(size * layout.side + 2 * layout.around);
    expect(layout.around).toBeGreaterThan(layout.side / 2);
  });

  it("finds the square under a finger, and none beside the board", () => {
    const layout = layBoard({ size: 3 }, { width: 720, height: 378 });
    for (let square = 0; square < 9; square++) {
      const { x, y } = placeOfSquare(layout, square);
      expect(squareUnder(layout, { x, y })).toBe(square);
      expect(squareUnder(layout, { x: x + layout.side - 1, y: y + layout.side - 1 })).toBe(square);
    }
    expect(squareUnder(layout, { x: layout.around - 1, y: 200 })).toBeNull();
    expect(squareUnder(layout, { x: 200, y: layout.width - 1 })).toBeNull();
  });

  it("goes round the edge clockwise from the top left corner", () => {
    expect([0, 3, 6, 9].map((place) => edgeAt(3, place))).toEqual([
      { x: 0.5, y: 0, side: 0 },
      { x: 3, y: 0.5, side: 1 },
      { x: 2.5, y: 3, side: 2 },
      { x: 0, y: 2.5, side: 3 },
    ]);
  });
});
