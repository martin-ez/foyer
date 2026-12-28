import { addDays, daysBetween, mondayOf, quiltPieces, quiltPiecesLimit } from "@foyer/shared";
import { quilt as sizes } from "../design/tokens";
import { monthName } from "../household/date-words";
import { isSame } from "../household/household-context";
import { doneOn, type QuiltedHabit } from "./quilt";

/** Where the days of a quilt lie, in points from its top left: weeks side by side, each from its
 *  Monday down, `side` apart, under the names of the months. */
export type QuiltLayout = {
  first: string;
  last: string;
  side: number;
  top: number;
  width: number;
  height: number;
};

type Piece = { habit: QuiltedHabit; depth: number };

/** The colour of a habit's pieces when they're as deep as `depth`, or of a day without any for
 *  null. */
export type ColourOf = (piece: Piece | null) => string;

/** Where the days up to `today` lie when `room` points of them are in sight, under months `top`
 *  tall. */
export function layQuilt(room: number, top: number, today: string): QuiltLayout {
  const inSight = Math.max(sizes.leastInSight, Math.round(room / sizes.week));
  const side = room / inSight;
  return {
    first: addDays(mondayOf(today), -7 * (sizes.weeks - 1)),
    last: today,
    side,
    top,
    width: sizes.weeks * side,
    height: top + 7 * side,
  };
}

/** The day at a place of the quilt, or null where there's none yet. */
export function dayUnder(
  { first, last, side, top }: QuiltLayout,
  { x, y }: { x: number; y: number },
): string | null {
  const [week, row] = [Math.floor(x / side), Math.floor((y - top) / side)];
  if (row < 0 || row > 6) return null;
  const day = addDays(first, week * 7 + row);
  return day < first || day > last ? null : day;
}

/** Where a day's square lies, and how wide and round it is. */
export function squareOf({ first, side, top }: QuiltLayout, day: string) {
  const at = daysBetween(first, day);
  const inset = side * sizes.inset;
  const wide = side - 2 * inset;
  return {
    left: Math.floor(at / 7) * side + inset,
    top: top + (at % 7) * side + inset,
    side: wide,
    corner: wide * sizes.corner,
  };
}

/** The names of the months, each over the first week that ends in it, but for the month the quilt
 *  starts in and those too close to the one before. */
export function monthsOver({ first, side, last }: QuiltLayout, between: number) {
  const months: { name: string; left: number }[] = [];
  let [month, taken] = [first.slice(0, 7), Number.NEGATIVE_INFINITY];
  for (let week = 0; week < sizes.weeks; week += 1) {
    const sunday = addDays(first, week * 7 + 6);
    const left = week * side;
    if (sunday.slice(0, 7) === month) continue;
    month = sunday.slice(0, 7);
    if (left - taken <= between) continue;
    months.push({ name: monthName(sunday, last).name.slice(0, 3), left });
    taken = left;
  }
  return months;
}

/** The outlines of a quilt's pieces, in the order to paint them: one for each of the colours that
 *  `colourOf` gives them, and then one for each colour of those that lie on top. */
export function quiltOutlines(
  layout: QuiltLayout,
  quilt: readonly QuiltedHabit[],
  colourOf: ColourOf,
): { colour: string; isOnTop: boolean; outline: string }[] {
  const { under, onTop } = shapesOf(layout, quilt);
  return [under, onTop].flatMap((shapes) => {
    const outlines = new Map<string, string>();
    for (const { piece, outline } of shapes) {
      const colour = colourOf(piece);
      outlines.set(colour, (outlines.get(colour) ?? "") + outline);
    }
    const isOnTop = shapes === onTop;
    return [...outlines].map(([colour, outline]) => ({ colour, isOnTop, outline }));
  });
}

type Shape = { piece: Piece | null; outline: string };
type Shapes = { under: Shape[]; onTop: Shape[] };

let last: { layout: QuiltLayout; quilt: readonly QuiltedHabit[]; shapes: Shapes } | null = null;

function shapesOf(layout: QuiltLayout, quilt: readonly QuiltedHabit[]): Shapes {
  if (!last || !isSame(last.layout, layout) || !isSame(last.quilt, quilt)) {
    last = { layout, quilt, shapes: shapesIn(layout, quilt) };
  }
  return last.shapes;
}

function shapesIn(layout: QuiltLayout, quilt: readonly QuiltedHabit[]): Shapes {
  const [under, onTop] = [gatherShapes(), gatherShapes()];
  for (let day = layout.first; day <= layout.last; day = addDays(day, 1)) {
    const square = squareOf(layout, day);
    const done = doneOn(quilt, day).slice(0, quiltPiecesLimit);
    if (done.length === 0) under.add(null, outlineOf(wholeSquare, square));
    for (const { habit: index, isOnTop, corners } of quiltPieces(day, done.length)) {
      const habit = done[index];
      if (!habit) continue;
      const piece = { habit, depth: habit.depths.get(day) ?? 0 };
      (isOnTop ? onTop : under).add(piece, outlineOf(corners, square));
    }
  }
  return { under: under.shapes, onTop: onTop.shapes };
}

/** Puts the outlines of the pieces of a habit that are as deep as each other in one shape. */
function gatherShapes() {
  const shapes: Shape[] = [];
  const known = new Map<QuiltedHabit | null, Map<number, Shape>>();
  const add = (piece: Piece | null, outline: string) => {
    const { habit, depth } = piece ?? { habit: null, depth: 0 };
    const byDepth = known.get(habit) ?? new Map<number, Shape>();
    known.set(habit, byDepth);
    const same = byDepth.get(depth);
    if (same) {
      same.outline += outline;
      return;
    }
    const shape = { piece, outline };
    byDepth.set(depth, shape);
    shapes.push(shape);
  };
  return { shapes, add };
}

type Corner = readonly [x: number, y: number];
type Square = ReturnType<typeof squareOf>;

const wholeSquare: readonly Corner[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

function outlineOf(corners: readonly Corner[], { left, top, side, corner }: Square): string {
  const at = ([x, y]: Corner) => `${rounded(left + x * side)} ${rounded(top + y * side)}`;
  const turn = isClockwise(corners) ? 1 : 0;
  const parts = corners.map((each, index) => {
    if (!isOnSquare(each)) return at(each);
    const before = corners.at(index - 1) ?? each;
    const after = corners[(index + 1) % corners.length] ?? each;
    const radius = rounded(corner);
    return `${at(startOfRoundCorner(each, before))}A${radius} ${radius} 0 0 ${turn} ${at(startOfRoundCorner(each, after))}`;
  });
  return `M${parts.join("L")}Z`;
}

function startOfRoundCorner([x, y]: Corner, [toX, toY]: Corner): Corner {
  const across = x !== toX && y !== toY;
  const by = across ? sizes.corner * (1 - Math.SQRT1_2) : sizes.corner;
  return [x === toX ? x : x + (x === 0 ? by : -by), y === toY ? y : y + (y === 0 ? by : -by)];
}

function isOnSquare(corner: Corner): boolean {
  return corner.every((each) => each === 0 || each === 1);
}

function isClockwise(corners: readonly Corner[]): boolean {
  return (
    corners.reduce((area, [x, y], index) => {
      const [nextX, nextY] = corners[(index + 1) % corners.length] ?? [x, y];
      return area + x * nextY - nextX * y;
    }, 0) > 0
  );
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}
