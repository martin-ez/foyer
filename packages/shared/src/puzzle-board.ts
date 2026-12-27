/** The kinds of square there are: one whose two pieces of yarn cross, and two whose pieces curve past
 *  each other, around the top left and bottom right corners, or around the other two. */
export const squareKinds = 3;

/** The board of a puzzle without its squares: where yarn that leaves a square goes. Sides go round
 *  from the top, as 0 to 3, and the places of the edge clockwise from the top left. */
export type Board = {
  size: number;
  /** The yarn whose button is at each place of the edge, or -1 for a loop. */
  buttons: readonly number[];
  /** The place a loop joins each place to, or -1 for a button. */
  joined: readonly number[];
  /** The places of each yarn's two buttons. */
  ends: readonly (readonly [number, number])[];
  /** Where yarn comes in from each place: the square and its side, as `square * 4 + side`. */
  enters: readonly number[];
  /** Where yarn that leaves a square by a side comes in, both as `square * 4 + side`, or for the edge,
   *  the place there, as `-1 - place`. */
  leaves: readonly number[];
};

/** Lays out the board of `size` squares a side with an edge written as `Puzzle.edge` says. */
export function boardOf(size: number, edge: string): Board {
  const places = [...edge];
  const buttons = places.map((at) => "ABC".indexOf(at));
  const joined = places.map((at, place) => {
    if (at === ">") return (place + 1) % places.length;
    return at === "<" ? (place + places.length - 1) % places.length : -1;
  });
  const ends = [0, 1, 2]
    .map((yarn): [number, number] => [buttons.indexOf(yarn), buttons.lastIndexOf(yarn)])
    .filter(([first]) => first >= 0);
  const leaves: number[] = new Array(size * size * 4).fill(0);
  const enters = places.map((_, place) => {
    const [side, along] = [Math.floor(place / size), place % size];
    const last = size - 1;
    const [row = 0, column = 0] = [
      [0, along],
      [along, last],
      [last, last - along],
      [last - along, 0],
    ][side] as [number, number];
    const enter = (row * size + column) * 4 + side;
    leaves[enter] = -1 - place;
    return enter;
  });
  for (let square = 0; square < size * size; square++) {
    if (square >= size) join(leaves, square, square - size, 0);
    if (square % size !== 0) join(leaves, square, square - 1, 3);
  }
  return { size, buttons, joined, ends, enters, leaves };
}

/** Follows the yarn from a place of the edge to the button where it ends, whose place it gives. What
 *  it passes goes in `path`: a piece of a square, as `square * 2 + piece`, or a loop, as `-1 - place`
 *  with the place it leaves. */
export function followYarn(
  { buttons, joined, enters, leaves }: Board,
  squares: ArrayLike<number>,
  from: number,
  path: number[],
): number {
  path.length = 0;
  let at = enters[from] as number;
  for (;;) {
    const square = at >> 2;
    const way = (squares[square] as number) * 4 + (at & 3);
    path.push(square * 2 + (pieceOf[way] as number));
    at = leaves[square * 4 + (outOf[way] as number)] as number;
    if (at >= 0) continue;
    const place = -1 - at;
    if ((buttons[place] as number) >= 0) return place;
    path.push(at);
    at = enters[joined[place] as number] as number;
  }
}

const outOf = [2, 3, 0, 1, 3, 2, 1, 0, 1, 0, 3, 2];
const pieceOf = [0, 1, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1];

function join(leaves: number[], square: number, before: number, side: number): void {
  leaves[square * 4 + side] = before * 4 + ((side + 2) % 4);
  leaves[before * 4 + ((side + 2) % 4)] = square * 4 + side;
}
