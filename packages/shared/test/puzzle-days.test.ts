import { describe, expect, it } from "vitest";
import { addDays, daysBetween } from "../src/dates";
import {
  fewestSlides,
  isHeld,
  linesWith,
  type Puzzle,
  type Slide,
  squaresAfter,
  type Twist,
  twistNames,
  writePuzzle,
  yarnOn,
} from "../src/puzzle";
import { makePuzzleOf, puzzleKindOf, puzzleOf } from "../src/puzzle-days";

const monday = "2026-12-28";
const weeks = 30;
const days = Array.from({ length: weeks * 7 }, (_, index) => addDays(monday, index));
const puzzles = new Map(days.map((day) => [day, puzzleOf(day)]));

const ranges = [
  [100, 160],
  [150, 300],
  [150, 300],
  [280, 450],
  [400, 750],
  [400, 750],
  [400, 750],
] as const;

const pinned = [
  ["2026-12-28", '{"n":3,"e":"><AB><BA><CC","s":"010011211"}'],
  ["2026-12-29", '{"n":3,"e":"BB><CAA><><C","s":"001002122","pin":3}'],
  ["2026-12-30", '{"n":3,"e":"><><CCB><BAA","s":"202001202","loose":1}'],
  ["2026-12-31", '{"n":4,"e":"BCC><><><B><A><A","s":"1201021122220202"}'],
  ["2027-01-01", '{"n":4,"e":"><><><CAB><BA><C","s":"0111022220021222","tied":[0,1]}'],
  ["2027-01-02", '{"n":4,"e":"CB><BC><A><><A><","s":"0221021220100022","cat":[8,9,13,12]}'],
  ["2027-01-03", '{"n":4,"e":"><AAB><C><><><CB","s":"1101012022011121","beads":[[3,0],[2,1]]}'],
  ["2027-01-04", '{"n":3,"e":"><><AC><BBCA","s":"102101122"}'],
  ["2027-01-05", '{"n":3,"e":"><CC><B><BAA","s":"110200010","tied":[1,0]}'],
  ["2027-01-06", '{"n":3,"e":"CC><B><><AAB","s":"100022122","cat":[6,3,4,7]}'],
  ["2027-01-07", '{"n":4,"e":"CA><AC><B><><B><","s":"0220220212212120"}'],
  ["2027-01-08", '{"n":4,"e":"<AABCC><><><B><>","s":"1221112101211122","beads":[[0,0],[6,1]]}'],
  ["2027-01-09", '{"n":4,"e":"BB><><CCA><A><><","s":"0001010110022201","pin":12}'],
  ["2027-01-10", '{"n":4,"e":"<BCCBA><A><><><>","s":"0211010200122021","loose":1}'],
] as const;

describe("the puzzle of a day", () => {
  it.each(pinned)("stays the same on %s", (day, written) => {
    expect(writePuzzle(puzzleOf(day))).toBe(written);
  });

  it("is of its weekday's size, with a twist on every day but Monday and Thursday", () => {
    for (const [day, { size, twist, squares, edge }] of puzzles) {
      const weekday = daysBetween(monday, day) % 7;
      expect(size).toBe(weekday < 3 ? 3 : 4);
      expect(twist === null).toBe(weekday === 0 || weekday === 3);
      expect(squares).toMatch(new RegExp(`^[012]{${size * size}}$`));
      expect(edge).toHaveLength(size * 4);
      expect(edge.replaceAll(/[<>]/g, "").split("").sort().join("")).toBe("AABBCC");
      expect(`${edge}${edge}`).toMatch(/^<?(?:[ABC]|><)*>?$/);
    }
  });

  it("has a size and a twist that are known before it's made", () => {
    for (const [day, { size, twist }] of puzzles) {
      expect(puzzleKindOf(day), day).toEqual({ size, twist: twist?.is ?? null });
    }
  });

  it("has each twist once a week, on another day the next, repeating every five weeks", () => {
    const twistsOf = (week: number) =>
      days.slice(week * 7, week * 7 + 7).map((day) => puzzles.get(day)?.twist?.is ?? null);
    for (let week = 0; week < weeks; week++) {
      const twists = twistsOf(week);
      expect(twists.filter((is) => is !== null).sort()).toEqual([...twistNames].sort());
      if (week === 0) continue;
      const before = twistsOf(week - 1);
      for (const is of twistNames) expect(twists.indexOf(is)).not.toBe(before.indexOf(is));
      if (week >= 5) expect(twists).toEqual(twistsOf(week - 5));
    }
  });

  it("needs exactly three slides, and is as hard as its weekday asks", () => {
    days.forEach((day, index) => {
      const { solving, ways, fewest } = triedAll(puzzles.get(day) as Puzzle);
      const [least, most] = ranges[index % 7] as readonly [number, number];
      expect(fewest, day).toBe(fewestSlides);
      expect(ways / solving, day).toBeGreaterThanOrEqual(least);
      expect(ways / solving, day).toBeLessThanOrEqual(most);
    });
  }, 120_000);

  it("keeps beads apart, and has the cat walk clockwise round four squares", () => {
    for (const { size, twist } of puzzles.values()) {
      if (twist?.is === "beads") expectTwoBeads(twist);
      if (twist?.is !== "cat") continue;
      const steps = twist.walk.map((square, at) => (twist.walk[(at + 1) % 4] as number) - square);
      const clockwise = [1, size, -1, -size];
      const from = clockwise.indexOf(steps[0] as number);
      expect(steps).toEqual([...clockwise.slice(from), ...clockwise.slice(0, from)]);
    }
  });

  it("doesn't change with how its making is spread out", () => {
    const making = makePuzzleOf(monday);
    const others = makePuzzleOf(addDays(monday, 1));
    for (;;) {
      others.next();
      const { done, value } = making.next();
      if (!done) continue;
      expect(writePuzzle(value)).toBe(writePuzzle(puzzleOf(monday)));
      return;
    }
  });
});

function expectTwoBeads({ beads }: Extract<Twist, { is: "beads" }>) {
  expect(new Set(beads.map(({ square }) => square)).size).toBe(2);
  expect(new Set(beads.map(({ yarn }) => yarn)).size).toBe(2);
}

function triedAll(puzzle: Puzzle): { ways: number; solving: number; fewest: number } {
  const solved = new Map<string, boolean>();
  let [ways, solving, fewest] = [0, 0, Number.POSITIVE_INFINITY];
  const tryFrom = (squares: string, slides: number) => {
    let isSolved = solved.get(squares);
    if (isSolved === undefined) {
      isSolved = yarnOn(puzzle, squares).isSolved;
      solved.set(squares, isSolved);
    }
    if (isSolved) fewest = Math.min(fewest, slides);
    if (slides === 3) {
      ways++;
      if (isSolved) solving++;
      return;
    }
    for (const slide of slidesFrom(puzzle, slides)) {
      tryFrom(squaresAfter({ ...puzzle, squares }, [slide]), slides + 1);
    }
  };
  tryFrom(puzzle.squares, 0);
  return { ways, solving, fewest };
}

function slidesFrom(puzzle: Puzzle, slides: number): Slide[] {
  const lines = Array.from({ length: puzzle.size }, (_, line) => line);
  return (["row", "column"] as const).flatMap((axis) =>
    lines
      .filter((line) => linesWith(puzzle, axis, line)[0] === line)
      .filter((line) => !isHeld(puzzle, slides, axis, line))
      .flatMap((line) => lines.slice(1).map((by) => ({ axis, line, by }))),
  );
}
