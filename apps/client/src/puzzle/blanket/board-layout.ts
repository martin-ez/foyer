import {
  type Blanket,
  type Cloth,
  clothsOf,
  lengthOfStrip,
  placeOnBoard,
  sizeOfCloth,
} from "@foyer/shared";
import { pastBlanket } from "../../design/cloth-shape";
import { type Drawn, drawnSquare } from "../../design/drawn-square";

/** A part of a drawing. */
export type Box = Drawn & { width: number; height: number };

/** Where a cloth waits beside the board: the middle of its place, how large that is, and how small and
 *  how turned the cloth lies there. */
export type Place = Box & { scale: number; turned: number };

/** Where everything of a blanket lies, in units of a drawing with `drawnSquare` to a square, from the
 *  top left corner of its board, and how many points each of those is. */
export type BlanketLayout = {
  scale: number;
  /** All that's drawn. */
  whole: Box;
  /** The board without the gaps along its edges. */
  board: Box;
  /** What's still there once it's finished: the blanket, with its seam and its fringe. */
  finished: Box;
  beside: { box: Box; columns: number; scale: number };
  /** The long cloth before it's cut, or null on a day without one. */
  long: Box | null;
};

/** What a layout needs to know of a blanket. Its numbers, which say where it has gaps, aren't known
 *  before it's made. */
export type ToLayOut = Pick<Blanket, "size"> & {
  numbers?: string;
  /** How many cloths it has without the long one. */
  cloths: number;
  /** How many squares long that is, or 0. */
  long: number;
};

/** How small the long cloth lies beside the board. */
export const longScale = 0.62;

const lies = {
  across: 460,
  tall: 108,
  from: 19,
  between: 12,
  part: 92,
  line: { above: 18, tall: 94 },
};
const underneath = { below: 36, tall: 120, columns: 4 };
const atTheRight = { away: 80, width: 160, tall: 138, columns: 2, scale: 0.41, fromLong: 50 };
const around = { sides: 12, top: 12, topOnPhone: 8 };

/** What to lay out of a blanket. */
export function toLayOut({ size, numbers, cloths, twist }: Blanket): ToLayOut {
  const long = twist?.is === "scissors" ? lengthOfStrip(twist.long) : 0;
  return { size, numbers, cloths: cloths.length, long };
}

/** Lays out a blanket as large as there's room for, with its cloths under the board, or at its right
 *  when `isWide`. Once it's `isFinished`, there's only the blanket. */
export function layBlanket(
  { size, numbers, cloths, long }: ToLayOut,
  room: { width: number; height: number },
  { isWide = false, isFinished = false }: { isWide?: boolean; isFinished?: boolean } = {},
): BlanketLayout {
  const board = boardWithoutGaps(size, numbers);
  const finished = {
    x: board.x - pastBlanket.sides,
    y: board.y - pastBlanket.top,
    width: board.width + 2 * pastBlanket.sides,
    height: board.height + pastBlanket.top + pastBlanket.bottom,
  };
  const laid = isWide ? besideIt(board, cloths, long) : underIt(board, size, cloths, long);
  const whole = isFinished ? finished : laid.whole;
  const side = Math.floor(
    Math.min(room.width / whole.width, room.height / whole.height) * drawnSquare,
  );
  return { ...laid, scale: Math.max(1, side) / drawnSquare, whole, board, finished };
}

/** Where a cloth waits while it isn't on the board. */
export function placeBeside(
  { beside, long }: BlanketLayout,
  blanket: Blanket,
  cut: number,
  index: number,
): Place {
  const part = index - blanket.cloths.length;
  const cloth = clothsOf(blanket, cut)[index] as Cloth;
  if (part >= 0 && long) {
    const width = sizeOfCloth(cloth).width * drawnSquare * longScale;
    const start = part === 0 ? -lies.between : cut * drawnSquare * longScale + lies.between;
    return {
      x: long.x + start + width / 2,
      y: long.y + long.height / 2,
      width,
      height: lies.part,
      scale: longScale,
      turned: part === 0 ? -1 : 1,
    };
  }
  const { box, columns, scale } = beside;
  return {
    x: box.x + ((index % columns) + 0.5) * box.width,
    y: box.y + (Math.floor(index / columns) + 0.5) * box.height,
    width: box.width,
    height: box.height,
    scale,
    turned: turns[index % turns.length] ?? 0,
  };
}

const turns = [-3, 2, -1.5, 3, 2.5, -2, 3, -2.5];

/** Where the middle of a cloth is that lies on a corner of the board. */
export function middleOn(blanket: Pick<Blanket, "size">, cloth: Cloth, corner: number): Drawn {
  const { x, y } = placeOnBoard(blanket, corner);
  const { width, height } = sizeOfCloth(cloth);
  return { x: (x + width / 2) * drawnSquare, y: (y + height / 2) * drawnSquare };
}

/** The corner that a cloth held with its middle at a point lies nearest to, null when it would hang
 *  over the edge there, and whether its middle is off the board. */
export function cornerUnder(
  { board }: BlanketLayout,
  { size }: Pick<Blanket, "size">,
  cloth: Cloth,
  middle: Drawn,
): { corner: number | null; isOff: boolean } {
  const { width, height } = sizeOfCloth(cloth);
  const isOff =
    middle.x < board.x - past ||
    middle.x > board.x + board.width + past ||
    middle.y < board.y - past ||
    middle.y > board.y + board.height + past;
  const x = Math.round(middle.x / drawnSquare - width / 2);
  const y = Math.round(middle.y / drawnSquare - height / 2);
  const isOn = x >= 0 && y >= 0 && x + width <= size && y + height <= size;
  return { corner: isOff || !isOn ? null : y * size + x, isOff };
}

const past = 20;

/** The places to cut the long cloth, each around its dotted line, with how many squares along it is. */
export function cutLines({ long }: BlanketLayout): (Box & { along: number })[] {
  if (!long) return [];
  const each = drawnSquare * longScale;
  const count = Math.round(long.width / each) - 1;
  return Array.from({ length: count }, (_, index) => ({
    along: index + 1,
    x: long.x + (index + 0.5) * each,
    y: long.y - lies.line.above,
    width: each,
    height: lies.line.tall,
  }));
}

/** Whether a point is in a box. */
export function isInside({ x, y, width, height }: Box, at: Drawn): boolean {
  return at.x >= x && at.x < x + width && at.y >= y && at.y < y + height;
}

function boardWithoutGaps(size: number, numbers?: string): Box {
  const squares = [...(numbers ?? "1".repeat(size * size))].flatMap((number, square) =>
    number === "0" ? [] : [placeOnBoard({ size }, square)],
  );
  const [xs, ys] = [squares.map(({ x }) => x), squares.map(({ y }) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return {
    x: left * drawnSquare,
    y: top * drawnSquare,
    width: (Math.max(...xs) + 1 - left) * drawnSquare,
    height: (Math.max(...ys) + 1 - top) * drawnSquare,
  };
}

type Laid = Pick<BlanketLayout, "whole" | "beside" | "long">;

function underIt(board: Box, size: number, cloths: number, long: number): Laid {
  const { below, tall, columns } = underneath;
  const width = size * drawnSquare;
  const x = board.x + board.width / 2 - width / 2;
  const y = board.y + board.height + below;
  const rows = Math.ceil(cloths / columns) * tall;
  const isSmall = size < 5;
  const height = board.height + below + rows + (long > 0 ? lies.tall : 0);
  return {
    beside: {
      box: { x, y, width: width / columns, height: tall },
      columns,
      scale: isSmall ? 0.31 : 0.37,
    },
    long: longCloth(long, x + width / 2, y + rows - 4),
    whole: {
      x,
      y: board.y - around.topOnPhone,
      width,
      height: height + around.topOnPhone,
    },
  };
}

function besideIt(board: Box, cloths: number, long: number): Laid {
  const { away, width, tall, columns, scale, fromLong } = atTheRight;
  const rows = Math.ceil(cloths / columns) * tall;
  const height = Math.max(board.height + (long > 0 ? lies.tall : 0), rows);
  const middle = board.x + board.width / 2;
  const across = Math.max(board.width, long > 0 ? lies.across : 0);
  const left = Math.min(board.x, middle - across / 2);
  const right = board.x + board.width + away;
  const x = long > 0 ? Math.max(right, middle + across / 2 + fromLong) : right;
  return {
    beside: { box: { x, y: board.y + (height - rows) / 2, width, height: tall }, columns, scale },
    long: longCloth(long, middle, board.y + board.height + 24),
    whole: {
      x: left - around.sides,
      y: board.y - around.top,
      width: x + columns * width - left + 2 * around.sides,
      height: height + 2 * around.top,
    },
  };
}

function longCloth(long: number, middle: number, top: number): Box | null {
  if (long === 0) return null;
  const width = long * drawnSquare * longScale;
  const height = drawnSquare * longScale;
  return { x: middle - width / 2 + 14, y: top + lies.from, width, height };
}
