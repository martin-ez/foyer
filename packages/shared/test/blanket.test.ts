import { describe, expect, it } from "vitest";
import {
  type Blanket,
  canBeSewn,
  cantCover,
  clothsOf,
  isBlanketFinished,
  type LaidCloths,
  laidAsSolved,
  laidIfItFits,
  nothingLaid,
  readBlanket,
  sizeOfCloth,
  solvedBlanket,
  squaresUnder,
  stillToCome,
  withCloth,
  withCut,
  withoutCut,
  writeBlanket,
} from "../src/blanket";

const plain = readBlanket('{"n":3,"s":"111121011","c":["a-","d-","2|"]}');
const withCat = readBlanket('{"n":3,"s":"221221000","c":["a|","d-","d-"],"cat":3}');
const withRibbon = readBlanket('{"n":3,"s":"110110011","c":["s|","2-"]}');
const withScissors = readBlanket('{"n":3,"s":"111001000","c":[],"long":"4|"}');

const lay = (blanket: Blanket, corners: LaidCloths["corners"], cut = 0): LaidCloths =>
  corners.reduce<LaidCloths>(
    (laid, corner, index) => withCloth(laid, index, corner),
    cut === 0 ? nothingLaid(blanket) : withCut(nothingLaid(blanket), cut),
  );

describe("laying a cloth", () => {
  it("takes one from each square it covers, whichever comes first", () => {
    const one = lay(plain, [0, null, null]);

    expect(stillToCome(plain, nothingLaid(plain))).toEqual([1, 1, 1, 1, 2, 1, 0, 1, 1]);
    expect(stillToCome(plain, one)).toEqual([0, 0, 1, 0, 1, 1, 0, 1, 1]);
    expect(stillToCome(plain, withCloth(one, 2, 7))).toEqual([0, 0, 1, 0, 1, 1, 0, 0, 0]);
  });

  it("moves it from where it was, and gives back what it covered when it's taken back", () => {
    const moved = withCloth(lay(plain, [0, null, null]), 0, 1);

    expect(stillToCome(plain, moved)).toEqual([1, 0, 0, 1, 1, 0, 0, 1, 1]);
    expect(withCloth(moved, 0, null)).toEqual(nothingLaid(plain));
  });

  it("can't cover a gap, or a square that has all its cloths", () => {
    const one = lay(plain, [0, null, null]);

    expect(cantCover(plain, one, 1, 3)).toEqual([3]);
    expect(cantCover(plain, one, 2, 6)).toEqual([6]);
    expect(cantCover(plain, one, 2, 7)).toEqual([]);
  });

  it("doesn't get in its own way when it moves", () => {
    expect(cantCover(plain, lay(plain, [0, null, null]), 0, 1)).toEqual([]);
  });

  it("can't hang over the edge", () => {
    expect(squaresUnder(plain, "d-", { x: 0, y: 2 })).toEqual([6, 7, 8]);
    expect(squaresUnder(plain, "d-", { x: 1, y: 0 })).toBeNull();
    expect(squaresUnder(plain, "e-", { x: 0, y: 1 })).toBeNull();
    expect(squaresUnder(plain, "1-", { x: -1, y: 0 })).toBeNull();
    expect(squaresUnder(plain, "1-", { x: 0, y: -1 })).toBeNull();
  });
});

describe("the cat", () => {
  it("hides what's still to come under it", () => {
    expect(stillToCome(withCat, nothingLaid(withCat))).toEqual([2, 2, 1, null, null, 1, 0, 0, 0]);
  });

  it("lets every cloth slide under it, and stops them beside it", () => {
    const two = lay(withCat, [null, 3, null]);

    expect(cantCover(withCat, two, 0, 0)).toEqual([]);
    expect(cantCover(withCat, two, 2, 3)).toEqual([5]);
    expect(cantCover(withCat, two, 0, 3)).toEqual([6, 7]);
  });

  it("doesn't keep a blanket from being finished", () => {
    expect(isBlanketFinished(withCat, lay(withCat, [0, 0, null]))).toBe(false);
    expect(isBlanketFinished(withCat, lay(withCat, [0, 0, 3]))).toBe(true);
  });
});

describe("the ribbon", () => {
  it("ties two patches that cover squares, and leaves those between them", () => {
    const tied = lay(withRibbon, [0, null]);

    expect(sizeOfCloth("s|")).toEqual({ width: 3, height: 3 });
    expect(stillToCome(withRibbon, tied)).toEqual([0, 0, 0, 1, 1, 0, 0, 0, 0]);
    expect(isBlanketFinished(withRibbon, withCloth(tied, 1, 3))).toBe(true);
  });

  it("has both patches on squares that can take them", () => {
    const beside = readBlanket('{"n":3,"s":"110110001","c":["s|","2-"]}');

    expect(cantCover(beside, nothingLaid(beside), 0, 0)).toEqual([7]);
  });
});

describe("the scissors", () => {
  it("cut the long cloth in two parts, which come last", () => {
    expect(clothsOf(withScissors, 0)).toEqual([]);
    expect(clothsOf(withScissors, 1)).toEqual(["1|", "3|"]);
    expect(clothsOf(withScissors, 3)).toEqual(["3|", "1|"]);
    expect(withCut(nothingLaid(withScissors), 3)).toEqual({ corners: [null, null], cut: 3 });
  });

  it("leave a blanket unfinished until both parts are laid", () => {
    expect(isBlanketFinished(withScissors, nothingLaid(withScissors))).toBe(false);
    expect(isBlanketFinished(withScissors, lay(withScissors, [0, null], 3))).toBe(false);
    expect(isBlanketFinished(withScissors, lay(withScissors, [0, 5], 3))).toBe(true);
    expect(isBlanketFinished(withScissors, lay(withScissors, [5, 0], 1))).toBe(true);
  });

  it("can be taken back while neither part is on the board", () => {
    const blanket: Blanket = { ...withScissors, cloths: ["1-"] };
    const cut = lay(blanket, [0, null, null], 2);

    expect(canBeSewn(blanket, cut, 1)).toBe(true);
    expect(canBeSewn(blanket, cut, 2)).toBe(true);
    expect(canBeSewn(blanket, cut, 0)).toBe(false);
    expect(canBeSewn(blanket, withCloth(cut, 2, 1), 1)).toBe(false);
    expect(withoutCut(blanket, cut)).toEqual({ corners: [0], cut: 0 });
  });
});

describe("a finished blanket", () => {
  const finished = lay(plain, [0, null, 7]);

  it("has every cloth laid and no number left", () => {
    const one = readBlanket('{"n":3,"s":"111121011","c":["a-","k-","2|"]}');

    expect(isBlanketFinished(plain, finished)).toBe(false);
    expect(isBlanketFinished(one, lay(one, [0, null, 7]))).toBe(false);
    expect(isBlanketFinished(withRibbon, lay(withRibbon, [0, 3]))).toBe(true);
  });

  it("is the same with two cloths that look the same in each other's place", () => {
    expect(isBlanketFinished(withCat, lay(withCat, [0, 3, 0]))).toBe(true);
  });

  it("is kept as the column and the row of each cloth, and read back", () => {
    const laid = lay(withScissors, [0, 5], 3);
    const solved = solvedBlanket(withScissors, laid);

    expect(solved).toMatchObject({ columns: "02", rows: "01", cut: 3 });
    expect(laidAsSolved(withScissors, solved)).toEqual(laid);
  });

  it("isn't read back when it's of another puzzle", () => {
    expect(laidAsSolved(withScissors, { columns: "02", rows: "01", cut: 2 })).toBeNull();
    expect(laidAsSolved(withScissors, { columns: "022", rows: "011", cut: 3 })).toBeNull();
    expect(laidAsSolved(withScissors, { columns: "02", rows: "0", cut: 3 })).toBeNull();
    expect(laidAsSolved(plain, solvedBlanket(plain, finished))).toBeNull();
  });
});

describe("cloths that were left on a board", () => {
  it("go on where they were when they can lie there", () => {
    const laid = lay(plain, [0, null, 7]);

    expect(laidIfItFits(plain, laid)).toEqual(laid);
    expect(laidIfItFits(withScissors, lay(withScissors, [null, 0], 1))).not.toBeNull();
  });

  it.each([
    ["one too few", { corners: [0, null], cut: 0 }],
    ["one over the edge", { corners: [2, null, null], cut: 0 }],
    ["one over a gap", { corners: [3, null, null], cut: 0 }],
    ["one off the board", { corners: [-1, null, null], cut: 0 }],
    ["one between two squares", { corners: [0.5, null, null], cut: 0 }],
    ["one cut that can't be", { corners: [null, null, null, null, null], cut: 2 }],
  ])("aren't gone on with when there's %s", (_, laid) => {
    expect(laidIfItFits(plain, laid)).toBeNull();
  });

  it("aren't gone on with when the long cloth is cut past its end", () => {
    expect(laidIfItFits(withScissors, { corners: [null, null], cut: 4 })).toBeNull();
  });
});

describe("a blanket written down", () => {
  it.each([
    ["plain", plain],
    ["with a cat", withCat],
    ["with a ribbon", withRibbon],
    ["with scissors", withScissors],
  ])("reads back the same when it's %s", (_, blanket) => {
    expect(readBlanket(writeBlanket(blanket))).toEqual(blanket);
  });
});
