import type { Puzzle } from "@foyer/shared";

/** Where the squares of a board lie, in whole points, so that yarn meets from one to the next: how
 *  wide each is, and how far they stay from the board's edges, for the loops and the buttons
 *  around them. */
export type BoardLayout = { size: number; side: number; around: number; width: number };

/** Where something is on a board. */
export type OnSquares = { x: number; y: number };

const aroundSquare = 0.6;

/** Lays the squares of a puzzle on the largest board there's room for. */
export function layBoard(
  { size }: Pick<Puzzle, "size">,
  room: { width: number; height: number },
): BoardLayout {
  const width = Math.min(room.width, room.height);
  const side = Math.max(1, Math.floor(width / (size + 2 * aroundSquare)));
  const around = Math.round(side * aroundSquare);
  return { size, side, around, width: size * side + 2 * around };
}

/** Where the top left corner of a square is, in points. */
export function placeOfSquare({ size, side, around }: BoardLayout, square: number): OnSquares {
  return { x: around + (square % size) * side, y: around + Math.floor(square / size) * side };
}

/** The square at a point of the board, or null beside them all. */
export function squareUnder({ size, side, around }: BoardLayout, { x, y }: OnSquares) {
  const [column, row] = [Math.floor((x - around) / side), Math.floor((y - around) / side)];
  const isBeside = Math.min(row, column) < 0 || Math.max(row, column) >= size;
  return isBeside ? null : row * size + column;
}

/** Where yarn leaves the board at a place of its edge, in squares from the top left one's corner,
 *  and which side of the board that's on, clockwise from the top. */
export function edgeAt(size: number, place: number): OnSquares & { side: 0 | 1 | 2 | 3 } {
  const [side, along] = [Math.floor(place / size) as 0 | 1 | 2 | 3, (place % size) + 0.5];
  const back = size - along;
  const [x = 0, y = 0] = [
    [along, 0],
    [size, along],
    [back, size],
    [0, back],
  ][side] as [number, number];
  return { x, y, side };
}
