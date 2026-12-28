import {
  heldSquare,
  isHeld,
  lineOf,
  linesWith,
  type Puzzle,
  type Slide,
  type Twist,
  type Yarn,
  type YarnOnBoard,
} from "@foyer/shared";
import { countWords } from "../../household/date-words";
import { edgeAt } from "./board-layout";

const yarnNames: Record<Yarn, string> = { 0: "berry", 1: "ochre", 2: "teal" };

/** What each twist is called, and what it asks for. */
export const twistWords: Record<Twist["is"], { name: string; asks: string }> = {
  beads: { name: "Beads", asks: "Each bead needs yarn of its own colour through its square." },
  pin: { name: "The pin", asks: "The pinned square holds its row and its column still." },
  loose: {
    name: "No loose yarn",
    asks: "No grey is left at the end. Every piece belongs to a colour.",
  },
  tied: { name: "Tied together", asks: "The two lines tied with a bow always slide together." },
  cat: {
    name: "The cat",
    asks: "It holds its row and its column still. After each slide, it walks on to its paw prints.",
  },
};

/** What screen readers say of a square: where it is, what yarn is on it, the buttons beside it, and
 *  what holds it. */
export function squareWords(
  puzzle: Puzzle,
  { squares, count }: { squares: string; count: number },
  yarn: YarnOnBoard,
  square: number,
): string {
  const { twist } = puzzle;
  const [row, column] = [lineOf(puzzle, square, "row"), lineOf(puzzle, square, "column")];
  const isStill = isHeld(puzzle, count, "row", row) || isHeld(puzzle, count, "column", column);
  const isTied =
    twist?.is === "tied" &&
    linesWith(puzzle, twist.axis, twist.axis === "row" ? row : column).length > 1;
  const said = [
    `Row ${row + 1}, column ${column + 1}: ${piecesWords(squares[square], yarn.pieces[square])}`,
    yarn.crossed.has(square) ? "two colours cross" : "",
    ...buttonsBeside(puzzle, square).map(({ of, side }) => `${yarnNames[of]} button ${side}`),
    beadWords(puzzle, yarn, square),
    twist?.is === "pin" && twist.square === square ? "pinned" : "",
    twist?.is === "cat" && heldSquare(puzzle, count) === square ? "the cat is here" : "",
    twist?.is === "cat" && heldSquare(puzzle, count + 1) === square ? "the cat goes here next" : "",
    isStill ? "held still" : "",
    isTied ? `tied to the ${twist.axis} beside it` : "",
  ];
  return said.filter(Boolean).join(", ");
}

/** What a slide did, for screen readers. */
export function slidWords(
  puzzle: Puzzle,
  { axis, line, by }: Slide,
  { crossed }: YarnOnBoard,
): string {
  const lines = linesWith(puzzle, axis, line).map((each) => each + 1);
  const name = `${axis === "row" ? "Row" : "Column"}${lines.length > 1 ? "s" : ""} ${lines.join(" and ")}`;
  const isBack = by > puzzle.size / 2;
  const way = axis === "row" ? (isBack ? "left" : "right") : isBack ? "up" : "down";
  const far = isBack ? puzzle.size - by : by;
  return `${name} slid ${far} ${way}. ${crossedWords(crossed.size)}`;
}

/** How many squares have two colours crossing, for screen readers. */
export function crossedWords(count: number): string {
  if (count === 0) return "No colours cross";
  return `Two colours cross in ${countWords(count, "square")}`;
}

/** What the page says once a puzzle is solved. */
export function solvedWords(slides: number, fewest: number): string {
  const isFewest = slides <= fewest ? ", the fewest possible" : "";
  return `Untangled in ${countWords(slides, "slide")}${isFewest}`;
}

function piecesWords(
  square: string | undefined,
  [first, second]: readonly [Yarn | null, Yarn | null] = [null, null],
): string {
  const [one, other] = [first, second].map((yarn) => (yarn === null ? "loose" : yarnNames[yarn]));
  if (square === "0") return `a crossing, ${one} yarn down and ${other} yarn across`;
  const [top, bottom] =
    square === "1" ? ["top left", "bottom right"] : ["top right", "bottom left"];
  return `two curves, ${one} yarn at the ${top} and ${other} yarn at the ${bottom}`;
}

function buttonsBeside({ size, edge }: Puzzle, square: number): { of: Yarn; side: string }[] {
  const [row, column] = [Math.floor(square / size), square % size];
  return [...edge].flatMap((what, place) => {
    const of = "ABC".indexOf(what);
    const { x, y, side } = edgeAt(size, place);
    const isBeside =
      Math.min(Math.floor(x), size - 1) === column && Math.min(Math.floor(y), size - 1) === row;
    if (of < 0 || !isBeside) return [];
    return [
      { of: of as Yarn, side: ["above", "on the right", "below", "on the left"][side] ?? "" },
    ];
  });
}

function beadWords({ twist }: Puzzle, yarn: YarnOnBoard, square: number): string {
  const bead = twist?.is === "beads" ? twist.beads.find((each) => each.square === square) : null;
  if (!bead) return "";
  const isThreaded = yarn.pieces[square]?.includes(bead.yarn);
  return isThreaded
    ? `${yarnNames[bead.yarn]} bead threaded`
    : `needs ${yarnNames[bead.yarn]} yarn for its bead`;
}
