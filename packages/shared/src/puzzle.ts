import { type Board, boardOf, followYarn } from "./puzzle-board";
import type { SpaceColour } from "./space-colour";

/** One of a puzzle's three yarns. */
export type Yarn = 0 | 1 | 2;

/** What makes a puzzle different from a plain one: squares that need a yarn of a colour through them,
 *  one that holds its row and its column still, no loose yarn left at the end, two rows or columns
 *  that slide as one, or a cat that holds the square it's on and walks on with each slide. */
export type Twist =
  | { is: "beads"; beads: readonly { square: number; yarn: Yarn }[] }
  | { is: "pin"; square: number }
  | { is: "loose" }
  | { is: "tied"; axis: Axis; first: number }
  | { is: "cat"; walk: readonly number[] };

/** The names of the twists, in the order they take turns. */
export const twistNames = ["beads", "pin", "loose", "tied", "cat"] as const;

/** Yarn to untangle, on a board of `size` rows and columns. */
export type Puzzle = {
  size: number;
  /** What's at each place around the board, clockwise from the top left: `A`, `B` or `C` for a button
   *  of a yarn, `>` or `<` for a loop to the next place or the one before. */
  edge: string;
  /** Each square, row by row, before anything slides: `0` when its two pieces of yarn cross, `1` when
   *  they curve around the top left and bottom right corners, `2` around the other two. */
  squares: string;
  twist: Twist | null;
};

/** Whether a row or a column. */
export type Axis = "row" | "column";

/** A row or a column that slid `by` squares, to the right or down, from 1 to one less than all. */
export type Slide = { axis: Axis; line: number; by: number };

/** The yarn on a board: where each goes, and what that makes of it. */
export type YarnOnBoard = {
  /** Which yarn each of the two pieces of a square belongs to, or null for a loose one. The first is
   *  the one that goes down, or passes the top. */
  pieces: readonly (readonly [Yarn | null, Yarn | null])[];
  /** Which yarn the loop from each place marked `>` to the next belongs to, or null for a loose one. */
  loops: ReadonlyMap<number, Yarn | null>;
  /** The squares where two colours cross. */
  crossed: ReadonlySet<number>;
  isSolved: boolean;
};

/** What the household calls its puzzles, which have no title of their own. */
export const puzzleName = "Daily puzzle";

/** The colour of every member's puzzle, which nobody can change. */
export const puzzleColour: SpaceColour = "plum";

/** The fewest slides that solve a puzzle, which is the same for all. */
export const fewestSlides = 3;

/** What's explained once, the first time it's needed: how to play, and each twist. */
export const explainedOnce = ["rules", ...twistNames] as const;

/** A name of what's explained once. */
export type ExplainedOnce = (typeof explainedOnce)[number];

/** Whether a name is of something that's explained once. */
export function isExplainedOnce(name: string): name is ExplainedOnce {
  return explainedOnce.some((known) => known === name);
}

/** A board as someone solved it, and how many slides it took. */
export type SolvedPuzzle = { squares: string; slides: number };

/** Why a solved board can't be kept, or null when it can. */
export function solvedProblem({ squares, slides }: SolvedPuzzle): string | null {
  if (!/^(?:[012]{9}|[012]{16})$/.test(squares)) {
    return "The squares of a solved puzzle are 9 or 16 digits from 0 to 2.";
  }
  return slides >= fewestSlides ? null : `A puzzle takes at least ${fewestSlides} slides.`;
}

/** The square that the pin or the cat holds still once a puzzle had so many slides, or null. */
export function heldSquare({ twist }: Puzzle, slides: number): number | null {
  if (twist?.is === "pin") return twist.square;
  return twist?.is === "cat" ? (twist.walk[slides % twist.walk.length] ?? null) : null;
}

/** Whether a row or a column can't slide, once a puzzle had so many slides. */
export function isHeld(puzzle: Puzzle, slides: number, axis: Axis, line: number): boolean {
  const square = heldSquare(puzzle, slides);
  return square !== null && lineOf(puzzle, square, axis) === line;
}

/** Which row or column a square is in. */
export function lineOf({ size }: Puzzle, square: number, axis: Axis): number {
  return axis === "row" ? Math.floor(square / size) : square % size;
}

/** The rows or columns that slide with one, itself among them: both of two that are tied. */
export function linesWith({ twist }: Puzzle, axis: Axis, line: number): number[] {
  if (twist?.is !== "tied" || twist.axis !== axis) return [line];
  const both = [twist.first, twist.first + 1];
  return both.includes(line) ? both : [line];
}

/** The slides of a puzzle after one more. Sliding the same row or column again changes the last slide,
 *  or takes it back, but for the cat, which walks each time. */
export function withSlide(puzzle: Puzzle, slides: readonly Slide[], slide: Slide): Slide[] {
  const [line = slide.line] = linesWith(puzzle, slide.axis, slide.line);
  const last = slides.at(-1);
  const isSame = last?.axis === slide.axis && last.line === line && puzzle.twist?.is !== "cat";
  if (!isSame) return [...slides, { ...slide, line }];
  const by = (last.by + slide.by) % puzzle.size;
  return by === 0 ? slides.slice(0, -1) : [...slides.slice(0, -1), { ...last, by }];
}

/** The squares of a puzzle after some slides. */
export function squaresAfter(puzzle: Puzzle, slides: readonly Slide[]): string {
  return slides.reduce((squares, slide) => {
    const from = comesFrom(puzzle, slide);
    return from.map((square) => squares[square]).join("");
  }, puzzle.squares);
}

/** Which square each square of a board comes from in a slide. */
export function comesFrom(puzzle: Puzzle, { axis, line, by }: Slide): number[] {
  const { size } = puzzle;
  const lines = linesWith(puzzle, axis, line);
  return Array.from({ length: size * size }, (_, square) => {
    if (!lines.includes(lineOf(puzzle, square, axis))) return square;
    const [row, column] = [Math.floor(square / size), square % size];
    return axis === "row"
      ? row * size + ((column - by + size) % size)
      : ((row - by + size) % size) * size + column;
  });
}

/** Follows the yarn over the squares of a puzzle as they are now. A yarn that ends at the wrong button
 *  is of each button's colour for half of its way. */
export function yarnOn(puzzle: Puzzle, squares: string): YarnOnBoard {
  const { size, edge } = puzzle;
  const board = boardOf(size, edge);
  const kinds = [...squares].map(Number);
  const pieces = kinds.map((): [Yarn | null, Yarn | null] => [null, null]);
  const loops = new Map<number, Yarn | null>(
    [...edge].flatMap((at, place) => (at === ">" ? [[place, null]] : [])),
  );
  const path: number[] = [];
  const known = new Set<number>();
  board.buttons.forEach((yarn, from) => {
    if (yarn < 0 || known.has(from)) return;
    const to = followYarn(board, kinds, from, path);
    known.add(to);
    path.forEach((passed, index) => {
      const at = index * 2 < path.length ? from : to;
      const colour = board.buttons[at] as Yarn;
      const place = -1 - passed;
      if (passed < 0) loops.set(loops.has(place) ? place : (board.joined[place] as number), colour);
      else (pieces[passed >> 1] as [Yarn | null, Yarn | null])[passed & 1] = colour;
    });
  });
  const crossed = pieces.flatMap(([one, other], square) =>
    kinds[square] === 0 && one !== null && other !== null && one !== other ? [square] : [],
  );
  return { pieces, loops, crossed: new Set(crossed), isSolved: isSolved(puzzle, board, kinds) };
}

/** Whether every yarn joins its two buttons, no two colours cross and the twist has what it asks. */
export function isSolved({ twist }: Puzzle, board: Board, squares: ArrayLike<number>): boolean {
  passedBy.fill(-1);
  let passed = 0;
  for (let yarn = 0; yarn < board.ends.length; yarn++) {
    const [from, to] = board.ends[yarn] as readonly [number, number];
    if (followYarn(board, squares, from, way) !== to) return false;
    for (let index = 0; index < way.length; index++) {
      const piece = way[index] as number;
      if (piece < 0) continue;
      const beside = passedBy[piece ^ 1] as number;
      if (squares[piece >> 1] === 0 && beside >= 0 && beside !== yarn) return false;
      passedBy[piece] = yarn;
      passed++;
    }
  }
  if (twist?.is === "loose") return passed === board.size * board.size * 2;
  if (twist?.is !== "beads") return true;
  return twist.beads.every(
    ({ square, yarn }) => passedBy[square * 2] === yarn || passedBy[square * 2 + 1] === yarn,
  );
}

const way: number[] = [];
const passedBy: number[] = new Array(32).fill(-1);

/** Writes a puzzle as JSON, in the fewest letters. */
export function writePuzzle({ size, edge, squares, twist }: Puzzle): string {
  return JSON.stringify({ n: size, e: edge, s: squares, ...(twist ? writtenTwist(twist) : {}) });
}

/** Reads a puzzle that `writePuzzle` wrote. */
export function readPuzzle(written: string): Puzzle {
  const { n, e, s, beads, pin, loose, tied, cat } = JSON.parse(written) as WrittenPuzzle;
  const twist: Twist | null = beads
    ? { is: "beads", beads: beads.map(([square, yarn]) => ({ square, yarn })) }
    : pin !== undefined
      ? { is: "pin", square: pin }
      : loose
        ? { is: "loose" }
        : tied
          ? { is: "tied", axis: tied[0] === 0 ? "row" : "column", first: tied[1] }
          : cat
            ? { is: "cat", walk: cat }
            : null;
  return { size: n, edge: e, squares: s, twist };
}

type WrittenTwist = {
  beads?: [square: number, yarn: Yarn][];
  pin?: number;
  loose?: 1;
  tied?: [axis: 0 | 1, first: number];
  cat?: readonly number[];
};

type WrittenPuzzle = { n: number; e: string; s: string } & WrittenTwist;

function writtenTwist(twist: Twist): WrittenTwist {
  switch (twist.is) {
    case "beads":
      return { beads: twist.beads.map(({ square, yarn }) => [square, yarn]) };
    case "pin":
      return { pin: twist.square };
    case "loose":
      return { loose: 1 };
    case "tied":
      return { tied: [twist.axis === "row" ? 0 : 1, twist.first] };
    case "cat":
      return { cat: twist.walk };
  }
}
