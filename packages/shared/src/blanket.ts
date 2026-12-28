import { create } from "@bufbuild/protobuf";
import { type BlanketSolved, BlanketSolvedSchema } from "./gen/foyer/documents/v1/item_pb";

const shapes = {
  a: ["##", "##"],
  b: ["###", "###"],
  c: ["##", "##", "##"],
  d: ["###"],
  e: ["#", "#", "#"],
  f: ["#.", "##"],
  g: [".#", "##"],
  i: ["#.", "#.", "##"],
  j: ["###", "..#"],
  k: [".#.", "###", ".#."],
  p: ["#.#", "#.#"],
  q: ["##", "..", "##"],
  r: ["#..", "#.#", "..#"],
  s: ["##.", "...", ".##"],
  t: ["#.#", "..#"],
  u: ["#.", "..", "##"],
  1: ["#"],
  2: ["##"],
  3: ["###"],
  4: ["####"],
  5: ["#####"],
  6: ["######"],
} as const;

type Shape = keyof typeof shapes;

/** A cloth, as the letter of its shape, or how many squares long a strip is, and which way its stripes
 *  run: `-` across, or `|` down. Two that are written the same look the same. */
export type Cloth = `${Shape}${"-" | "|"}`;

/** What makes a blanket different from a plain one: a cat asleep on two squares side by side, whose
 *  numbers nobody sees, one cloth of two patches that a ribbon ties together, or a `long` cloth to cut
 *  in two besides the others. */
export type BlanketTwist =
  | { is: "cat"; squares: readonly [left: number, right: number] }
  | { is: "ribbon" }
  | { is: "scissors"; long: Cloth };

/** The names of the twists, in the order they take turns. */
export const blanketTwists = ["cat", "ribbon", "scissors"] as const;

/** A blanket to make, on a board of `size` rows and columns. */
export type Blanket = {
  size: number;
  /** How many cloths go on each square, row by row, from 1 to 4, or 0 where the board has a gap. */
  numbers: string;
  /** The cloths to lay, without the one to cut. */
  cloths: readonly Cloth[];
  twist: BlanketTwist | null;
};

/** How far a blanket is. A cloth that lies on the board has its `corner`, which is the square that the
 *  top left corner of the smallest rectangle around it is on. The two parts of the long cloth come
 *  after the others, once it's `cut`, which is how many squares long its first part is, or 0. */
export type LaidCloths = { corners: readonly (number | null)[]; cut: number };

/** Where a square of a cloth is, in squares from the cloth's corner. */
export type SquareOfCloth = { x: number; y: number };

/** The squares that a cloth covers. The two patches of a ribbon leave some between them. */
export function squaresOfCloth(cloth: Cloth): readonly SquareOfCloth[] {
  return cells[shapeOf(cloth)];
}

/** How many squares wide and tall the smallest rectangle around a cloth is. */
export function sizeOfCloth(cloth: Cloth): { width: number; height: number } {
  const rows = shapes[shapeOf(cloth)];
  return { width: rows[0].length, height: rows.length };
}

/** Whether a cloth is two patches on a ribbon. */
export function isTied(cloth: Cloth): boolean {
  return "pqrstu".includes(String(shapeOf(cloth)));
}

/** The cloths of a blanket whose long one is `cut` so many squares along, with its two parts last, or
 *  without them for 0. */
export function clothsOf({ cloths, twist }: Blanket, cut: number): readonly Cloth[] {
  if (twist?.is !== "scissors" || cut === 0) return cloths;
  const stripes = twist.long[1] as "-" | "|";
  const parts = [cut, lengthOfStrip(twist.long) - cut] as Extract<Shape, number>[];
  return [...cloths, ...parts.map((length): Cloth => `${length}${stripes}`)];
}

/** How many squares long a strip is. */
export function lengthOfStrip(strip: Cloth): number {
  return Number(shapeOf(strip));
}

/** A blanket before its first cloth. */
export function nothingLaid({ cloths }: Blanket): LaidCloths {
  return { corners: cloths.map(() => null), cut: 0 };
}

/** The squares under a cloth whose corner is on `corner`, or null when it hangs over the edge. */
export function squaresUnder(
  { size }: Pick<Blanket, "size">,
  cloth: Cloth,
  corner: SquareOfCloth,
): number[] | null {
  const { width, height } = sizeOfCloth(cloth);
  const isOn =
    corner.x >= 0 && corner.y >= 0 && corner.x + width <= size && corner.y + height <= size;
  if (!isOn) return null;
  return squaresOfCloth(cloth).map(({ x, y }) => (corner.y + y) * size + corner.x + x);
}

/** Where a square of a board is, in squares from its top left one. */
export function placeOnBoard({ size }: Pick<Blanket, "size">, square: number): SquareOfCloth {
  return { x: square % size, y: Math.floor(square / size) };
}

/** How many cloths each square still waits for: 0 for a gap or a square that's finished, less than
 *  that for one with too many, and null for those the cat hides. */
export function stillToCome(blanket: Blanket, { corners, cut }: LaidCloths): (number | null)[] {
  const left: (number | null)[] = [...blanket.numbers].map(Number);
  clothsOf(blanket, cut).forEach((cloth, index) => {
    const corner = corners[index] ?? null;
    if (corner === null) return;
    for (const square of squaresUnder(blanket, cloth, placeOnBoard(blanket, corner)) ?? []) {
      left[square] = (left[square] ?? 0) - 1;
    }
  });
  for (const square of hiddenIn(blanket)) left[square] = null;
  return left;
}

/** The squares that a cloth can't cover from a corner that keeps it on the board, wherever it lies
 *  now: the gaps, and those that have all their cloths. */
export function cantCover(
  blanket: Blanket,
  laid: LaidCloths,
  index: number,
  corner: number,
): number[] {
  const left = stillToCome(blanket, withCloth(laid, index, corner));
  const cloth = clothsOf(blanket, laid.cut)[index] as Cloth;
  const under = squaresUnder(blanket, cloth, placeOnBoard(blanket, corner)) ?? [];
  return under.filter((square) => (left[square] ?? 0) < 0);
}

/** A blanket once a cloth lies on `corner`, or beside the board for null. */
export function withCloth(laid: LaidCloths, index: number, corner: number | null): LaidCloths {
  return { ...laid, corners: laid.corners.map((was, each) => (each === index ? corner : was)) };
}

/** A blanket once its long cloth is cut so many squares along. */
export function withCut({ corners }: LaidCloths, cut: number): LaidCloths {
  return { corners: [...corners, null, null], cut };
}

/** Whether a cloth is a part of the long one that can be sewn back to the other: neither lies on the
 *  board. */
export function canBeSewn({ cloths }: Blanket, { corners, cut }: LaidCloths, index: number) {
  const parts = corners.slice(cloths.length);
  return cut > 0 && index >= cloths.length && parts.every((corner) => corner === null);
}

/** A blanket once the parts of its long cloth are sewn back together. */
export function withoutCut({ cloths }: Blanket, { corners }: LaidCloths): LaidCloths {
  return { corners: corners.slice(0, cloths.length), cut: 0 };
}

/** Whether every cloth is laid and no square waits for another. What the cat lies on has its number
 *  then too, as there's only one way to do it. */
export function isBlanketFinished(blanket: Blanket, laid: LaidCloths): boolean {
  const isAllThere = blanket.twist?.is !== "scissors" || laid.cut > 0;
  if (!isAllThere || laid.corners.includes(null)) return false;
  return stillToCome(blanket, laid).every((left) => left === null || left === 0);
}

/** What a day keeps of a finished blanket. */
export function solvedBlanket(blanket: Blanket, { corners, cut }: LaidCloths): BlanketSolved {
  const places = corners.map((corner) => placeOnBoard(blanket, corner ?? 0));
  return create(BlanketSolvedSchema, {
    columns: places.map(({ x }) => x).join(""),
    rows: places.map(({ y }) => y).join(""),
    cut,
  });
}

/** Where the cloths of a finished blanket lie, as a day keeps them, or null when they don't finish
 *  this one. */
export function laidAsSolved(
  blanket: Blanket,
  { columns, rows, cut }: Pick<BlanketSolved, "columns" | "rows" | "cut">,
): LaidCloths | null {
  const corners = [...columns].map((column, index) => Number(rows[index]) * blanket.size + +column);
  return laidWhereItFits(blanket, { corners, cut }, isBlanketFinished);
}

/** Some cloths laid on a blanket, or null when they aren't its cloths or can't lie like that. */
export function laidIfItFits(blanket: Blanket, laid: LaidCloths): LaidCloths | null {
  return laidWhereItFits(blanket, laid, () =>
    stillToCome(blanket, laid).every((left) => left === null || left >= 0),
  );
}

/** Why a finished blanket can't be kept, or null when it can. */
export function blanketProblem({ columns, rows, cut }: BlanketSolved): string | null {
  const isKept = /^[0-4]{5,8}$/.test(columns) && /^[0-4]{5,8}$/.test(rows);
  if (!isKept || columns.length !== rows.length) {
    return "The columns and the rows of a finished Blanket are 5 to 8 digits from 0 to 4, as many of each.";
  }
  return cut <= 5 ? null : "The long cloth of a Blanket is cut 5 squares along at most.";
}

/** Writes a blanket as JSON, in the fewest letters. */
export function writeBlanket({ size, numbers, cloths, twist }: Blanket): string {
  const { cat, long }: Pick<WrittenBlanket, "cat" | "long"> =
    twist?.is === "cat" ? { cat: twist.squares[0] } : twist?.is === "scissors" ? twist : {};
  return JSON.stringify({ n: size, s: numbers, c: cloths, cat, long });
}

/** Reads a blanket that `writeBlanket` wrote. */
export function readBlanket(written: string): Blanket {
  const { n, s, c, cat, long } = JSON.parse(written) as WrittenBlanket;
  const twist: BlanketTwist | null =
    cat !== undefined
      ? { is: "cat", squares: [cat, cat + 1] }
      : long
        ? { is: "scissors", long }
        : c.some(isTied)
          ? { is: "ribbon" }
          : null;
  return { size: n, numbers: s, cloths: c, twist };
}

type WrittenBlanket = { n: number; s: string; c: Cloth[]; cat?: number; long?: Cloth };

const cells = Object.fromEntries(
  Object.entries(shapes).map(([shape, rows]) => [
    shape,
    rows.flatMap((row, y) => [...row].flatMap((at, x) => (at === "#" ? [{ x, y }] : []))),
  ]),
) as unknown as Record<Shape, readonly SquareOfCloth[]>;

function shapeOf(cloth: Cloth): Shape {
  return cloth[0] as Shape;
}

function hiddenIn({ twist }: Blanket): readonly number[] {
  return twist?.is === "cat" ? twist.squares : [];
}

function laidWhereItFits(
  blanket: Blanket,
  laid: LaidCloths,
  isRight: (blanket: Blanket, laid: LaidCloths) => boolean,
): LaidCloths | null {
  const { corners, cut } = laid;
  const longest = blanket.twist?.is === "scissors" ? lengthOfStrip(blanket.twist.long) - 1 : 0;
  if (!Number.isInteger(cut) || cut < 0 || cut > longest) return null;
  const cloths = clothsOf(blanket, cut);
  const isOn = (corner: number | null, index: number) =>
    corner === null ||
    (Number.isInteger(corner) &&
      squaresUnder(blanket, cloths[index] as Cloth, placeOnBoard(blanket, corner)) !== null);
  if (corners.length !== cloths.length || !corners.every(isOn)) return null;
  return isRight(blanket, laid) ? laid : null;
}
