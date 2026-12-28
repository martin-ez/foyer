import { describe, expect, it } from "vitest";
import {
  areAllNew,
  type Handed,
  type HandMeDowns,
  handedDown,
  handedFrom,
  handOn,
  handsOnTo,
  isHanded,
  isNewWord,
  lettersBeside,
  moveAlong,
  nothingHanded,
  readHandMeDowns,
  readWord,
  takeHome,
  writeHandMeDowns,
} from "../src/hand-me-downs";

const line: HandMeDowns = {
  board: "line of four",
  language: "en",
  words: ["tied", "soil", "rose", "bring"],
  becomes: [["tie", "die"], ["sold", "slid"], ["rise"], ["boring"]],
};
const diamond: HandMeDowns = {
  board: "diamond",
  language: "en",
  words: ["gaming", "nine", "lake", "aged"],
  becomes: [["gang", "gain"], ["mine", "line"], ["like"], ["agenda", "gained"]],
};

const [i, d] = [1, 3].map((letter) => ({ word: 0, letter })) as [Letter, Letter];
const iOfSoil = { word: 1, letter: 2 };
const oOfRose = { word: 2, letter: 1 };
type Letter = { word: number; letter: number };

const wordsOf = (puzzle: HandMeDowns, handed: Handed) =>
  puzzle.words.map((_, word) => readWord(puzzle, handed, word));

const solvedLine = [
  { letter: d, to: 1, place: 4 },
  { letter: iOfSoil, to: 2, place: 1 },
  { letter: oOfRose, to: 3, place: 1 },
].reduce(
  (handed, { letter, to, place }) => handOn(line, handed, letter, to, place),
  nothingHanded(line),
);

describe("handing a letter on", () => {
  it("takes it out of its word and puts it where it goes in the other", () => {
    expect(wordsOf(line, nothingHanded(line))).toEqual(["tied", "soil", "rose", "bring"]);
    expect(wordsOf(line, handOn(line, nothingHanded(line), d, 1, 0))).toEqual([
      "tie",
      "dsoil",
      "rose",
      "bring",
    ]);
    expect(readWord(line, handOn(line, nothingHanded(line), d, 1, 4), 1)).toBe("soild");
  });

  it("goes only along an arrow", () => {
    expect(handOn(line, nothingHanded(line), d, 2, 0)).toEqual(nothingHanded(line));
    expect(handOn(line, nothingHanded(line), iOfSoil, 0, 0)).toEqual(nothingHanded(line));
  });

  it("sends the letter that the same arrow carried home", () => {
    const handed = handOn(line, nothingHanded(line), d, 1, 2);
    expect(lettersBeside(line, handed, i, 1)).toHaveLength(4);
    expect(wordsOf(line, handOn(line, handed, i, 1, 4)).slice(0, 2)).toEqual(["ted", "soili"]);
  });

  it("moves it to another place, and along another arrow of its word", () => {
    const m = { word: 0, letter: 2 };
    const once = handOn(diamond, nothingHanded(diamond), m, 1, 0);
    expect(wordsOf(diamond, once)).toEqual(["gaing", "mnine", "lake", "aged"]);
    expect(readWord(diamond, handOn(diamond, once, m, 1, 4), 1)).toBe("ninem");
    expect(wordsOf(diamond, handOn(diamond, once, m, 2, 1))).toEqual([
      "gaing",
      "nine",
      "lmake",
      "aged",
    ]);
  });

  it("keeps the letters that a word was handed where they are as its own leave", () => {
    const handed = handOn(line, nothingHanded(line), d, 1, 3);
    expect(readWord(line, handed, 1)).toBe("soidl");
    expect(readWord(line, handOn(line, handed, iOfSoil, 2, 1), 1)).toBe("sodl");
  });

  it("puts two letters from two words into one", () => {
    const n = { word: 1, letter: 0 };
    const a = { word: 2, letter: 1 };
    const once = handOn(diamond, nothingHanded(diamond), n, 3, 3);
    expect(readWord(diamond, once, 3)).toBe("agend");
    expect(readWord(diamond, handOn(diamond, once, a, 3, 5), 3)).toBe("agenda");
    expect(readWord(diamond, handOn(diamond, once, a, 3, 0), 3)).toBe("aagend");
  });

  it("says which words each hands on to", () => {
    expect([0, 1, 2, 3].map((word) => handsOnTo(diamond, word))).toEqual([[1, 2], [3], [3], []]);
  });
});

describe("taking a letter home", () => {
  it("puts it back where it was", () => {
    const handed = handOn(line, nothingHanded(line), i, 1, 0);
    expect(takeHome(line, handed, i)).toEqual(nothingHanded(line));
    expect(takeHome(line, nothingHanded(line), i)).toEqual(nothingHanded(line));
  });

  it("puts it after its neighbour when the word was handed a letter in between", () => {
    const without = handOn(line, nothingHanded(line), iOfSoil, 2, 1);
    const handed = handOn(line, without, d, 1, 2);
    expect(readWord(line, handed, 1)).toBe("sodl");
    expect(readWord(line, takeHome(line, handed, iOfSoil), 1)).toBe("soidl");
  });

  it("changes nothing for one that's there, whatever was handed to its word", () => {
    const handed = handOn(line, nothingHanded(line), d, 1, 2);
    expect(readWord(line, handed, 1)).toBe("sodil");
    expect(takeHome(line, handed, iOfSoil)).toEqual(handed);
  });
});

describe("moving a letter in its new word", () => {
  it("goes one place along, up to either end", () => {
    const first = handOn(line, nothingHanded(line), d, 1, 0);
    const second = moveAlong(line, first, d, 1);
    expect(readWord(line, second, 1)).toBe("sdoil");
    expect(moveAlong(line, second, d, -1)).toEqual(first);
    expect(moveAlong(line, first, d, -1)).toBe(first);
    const last = handOn(line, nothingHanded(line), d, 1, 4);
    expect(moveAlong(line, last, d, 1)).toBe(last);
  });

  it("leaves a letter that's in its own word alone", () => {
    expect(moveAlong(line, nothingHanded(line), d, -1)).toEqual(nothingHanded(line));
  });
});

describe("a solved board", () => {
  it("has a letter on every arrow and a new word everywhere", () => {
    expect(wordsOf(line, solvedLine)).toEqual(["tie", "sold", "rise", "boring"]);
    expect(areAllNew(line, solvedLine)).toBe(true);
    expect(areAllNew(line, nothingHanded(line))).toBe(false);
  });

  it("counts any real word, and nothing else", () => {
    const elsewhere = handOn(line, solvedLine, d, 1, 1);
    expect(readWord(line, elsewhere, 1)).toBe("sdol");
    expect(areAllNew(line, elsewhere)).toBe(false);
    const rarer = { ...line, becomes: [["tie"], ["sdol"], ["rise"], ["boring"]] };
    expect(areAllNew(rarer, elsewhere)).toBe(true);
  });

  it("has words that are done one by one, once their arrows carry a letter", () => {
    const first = handOn(line, nothingHanded(line), d, 1, 3);
    expect([0, 1, 2, 3].map((word) => isNewWord(line, first, word))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    const missing = { ...line, becomes: [["tie"], ["soidl"], [], []] };
    expect(isNewWord(missing, first, 1)).toBe(false);
  });

  it("is kept as a digit for each arrow", () => {
    expect(handedDown(solvedLine)).toEqual({ letters: "321", places: "311" });
    expect(handedDown(handOn(line, nothingHanded(line), d, 1, 3))).toBeNull();
    expect(handedFrom(line, { letters: "321", places: "311" })).toEqual(solvedLine);
  });

  it("isn't read when it's of another puzzle", () => {
    expect(handedFrom(line, { letters: "321", places: "301" })).toBeNull();
    expect(handedFrom(line, { letters: "3212", places: "3110" })).toBeNull();
    expect(handedFrom(line, { letters: "921", places: "311" })).toBeNull();
    expect(handedFrom(line, { letters: "321", places: "31" })).toBeNull();
  });
});

describe("what a device keeps", () => {
  it("reads a puzzle back as it was", () => {
    expect(readHandMeDowns(writeHandMeDowns(diamond))).toEqual(diamond);
  });

  it("knows a board left halfway from anything else", () => {
    const halfway = handOn(line, nothingHanded(line), d, 1, 3);
    expect(isHanded(line, JSON.parse(JSON.stringify(halfway)))).toBe(true);
    expect(isHanded(line, nothingHanded(line))).toBe(true);
    for (const other of [
      null,
      {},
      [null, null],
      [null, null, null, null],
      ["d", null, null],
      [{ letter: 4, place: 0 }, null, null],
      [{ letter: 3, place: 9 }, null, null],
      [{ letter: 3 }, null, null],
    ]) {
      expect(isHanded(line, other), JSON.stringify(other)).toBe(false);
    }
  });
});
