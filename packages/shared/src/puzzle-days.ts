import { daysBetween } from "./dates";
import {
  comesFrom,
  isHeld,
  isSolved,
  linesWith,
  type Puzzle,
  type Slide,
  type Twist,
  twistNames,
  type Yarn,
} from "./puzzle";
import { boardOf, squareKinds } from "./puzzle-board";

/** Makes the puzzle of a day, such as "2026-12-28", a little at a time: each step is a small part of
 *  the work, and the last gives the puzzle. The day alone decides it, so it's the same everywhere. */
export function* makePuzzleOf(day: string): Generator<undefined, Puzzle> {
  const { size, twist, hardness } = asked(day);
  const below = randomNumbers(day);
  for (;;) {
    const puzzle = randomPuzzle(size, twist, below);
    if (yield* isAsHardAs(puzzle, hardness)) return puzzle;
  }
}

/** The puzzle of a day, made all at once. */
export function puzzleOf(day: string): Puzzle {
  const making = makePuzzleOf(day);
  for (;;) {
    const { done, value } = making.next();
    if (done) return value;
  }
}

/** How many rows and columns the puzzle of a day has, and which twist, or null for none, which are
 *  known before it's made. */
export function puzzleKindOf(day: string): { size: number; twist: Twist["is"] | null } {
  const { size, twist } = asked(day);
  return { size, twist };
}

function asked(day: string) {
  const number = daysBetween(firstMonday, day);
  const week = Math.floor(number / 7);
  const { size, turn, hardness } = weekdays[number - week * 7] as Weekday;
  const twist = turn === null ? null : twistNames[(turn + week * 2) % twistNames.length];
  return { size, twist: twist ?? null, hardness };
}

const firstMonday = "1970-01-05";

/** What a weekday's puzzle is like: its size, which turn of the twists it takes, or null for a plain
 *  one, and between which two its hardness is. */
type Weekday = { size: number; turn: number | null; hardness: readonly [number, number] };

const weekdays: readonly Weekday[] = [
  { size: 3, turn: null, hardness: [100, 160] },
  { size: 3, turn: 0, hardness: [150, 300] },
  { size: 3, turn: 1, hardness: [150, 300] },
  { size: 4, turn: null, hardness: [280, 450] },
  { size: 4, turn: 2, hardness: [400, 750] },
  { size: 4, turn: 3, hardness: [400, 750] },
  { size: 4, turn: 4, hardness: [400, 750] },
];

/** Whether a puzzle needs exactly three slides, and one in so many ways of sliding three times, which
 *  is its hardness, solves it. */
function* isAsHardAs(
  puzzle: Puzzle,
  [least, most]: readonly [number, number],
): Generator<undefined, boolean> {
  const board = boardOf(puzzle.size, puzzle.edge);
  const solves = (squares: readonly number[]) => isSolved(puzzle, board, squares);
  const start = [...puzzle.squares].map(Number);
  if (solves(start)) return false;
  const [first, second, third] = [0, 1, 2].map((slides) => waysToSlide(puzzle, slides)) as [
    number[][],
    number[][],
    number[][],
  ];
  const afterOne = first.map((from) => from.map((square) => start[square] as number));
  if (afterOne.some(solves)) return false;
  const afterTwo = new Map<string, { squares: number[]; times: number }>();
  for (const squares of afterOne) {
    for (const from of second) {
      const slid = from.map((square) => squares[square] as number);
      const key = slid.join("");
      const same = afterTwo.get(key);
      if (same) same.times++;
      else afterTwo.set(key, { squares: slid, times: 1 });
    }
  }
  if ([...afterTwo.values()].some(({ squares }) => solves(squares))) return false;
  const ways = first.length * second.length * third.length;
  const after = [...start];
  let solving = 0;
  for (const { squares, times } of afterTwo.values()) {
    yield;
    for (const from of third) {
      for (let square = 0; square < from.length; square++) {
        after[square] = squares[from[square] as number] as number;
      }
      if (solves(after)) solving += times;
    }
    if (least * solving > ways) return false;
  }
  return ways <= most * solving;
}

/** Every way to slide once, after so many slides, each as which square each square comes from. */
function waysToSlide(puzzle: Puzzle, slides: number): number[][] {
  const lines = Array.from({ length: puzzle.size }, (_, line) => line);
  return (["row", "column"] as const).flatMap((axis) =>
    lines
      .filter((line) => !isHeld(puzzle, slides, axis, line))
      .filter((line) => linesWith(puzzle, axis, line)[0] === line)
      .flatMap((line) =>
        lines.slice(1).map((by): number[] => comesFrom(puzzle, { axis, line, by } satisfies Slide)),
      ),
  );
}

type Below = (count: number) => number;

function randomPuzzle(size: number, twist: Twist["is"] | null, below: Below): Puzzle {
  const edge = randomEdge(size, below);
  const squares = Array.from({ length: size * size }, () => below(squareKinds)).join("");
  return { size, edge, squares, twist: twist && randomTwist(twist, size, below) };
}

/** Two buttons for each of three yarns, and loops in the places left. */
function randomEdge(size: number, below: Below): string {
  const loops = (size * 4 - 6) / 2;
  const kinds = shuffled([..."ooo".repeat(2), ..."-".repeat(loops)], below);
  const yarns = shuffled([..."AABBCC"], below);
  const places = kinds.flatMap((kind) => (kind === "o" ? [yarns.pop() as string] : [">", "<"]));
  return (below(2) === 0 ? places : [...places.slice(1), places[0]]).join("");
}

function randomTwist(is: Twist["is"], size: number, below: Below): Twist {
  switch (is) {
    case "beads": {
      const [one, other] = shuffled(squaresOf(size), below) as [number, number];
      const [first, second] = shuffled<Yarn>([0, 1, 2], below) as [Yarn, Yarn];
      const beads = [
        { square: one, yarn: first },
        { square: other, yarn: second },
      ];
      return { is, beads };
    }
    case "pin":
      return { is, square: below(size * size) };
    case "loose":
      return { is };
    case "tied":
      return { is, axis: below(2) === 0 ? "row" : "column", first: below(size - 1) };
    case "cat": {
      const corner = below(size - 1) * size + below(size - 1);
      const around = [corner, corner + 1, corner + size + 1, corner + size];
      const from = below(around.length);
      return { is, walk: [...around.slice(from), ...around.slice(0, from)] };
    }
  }
}

function squaresOf(size: number): number[] {
  return Array.from({ length: size * size }, (_, square) => square);
}

function shuffled<T>(values: readonly T[], below: Below): T[] {
  const left = [...values];
  return values.map(() => left.splice(below(left.length), 1)[0] as T);
}

/** Whole numbers below a count that look random, always the same ones for the same `seed`. */
function randomNumbers(seed: string): Below {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  return (count) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % count;
  };
}
