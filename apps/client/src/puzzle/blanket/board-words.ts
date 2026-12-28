import {
  type Blanket,
  type BlanketTwist,
  type Cloth,
  canBeSewn,
  cantCover,
  clothsOf,
  type LaidCloths,
  lengthOfStrip,
  placeOnBoard,
  stillToCome,
} from "@foyer/shared";
import { countWords } from "../../household/date-words";
import type { Held } from "./blanket-game";

/** What each twist is called, and what it asks for. */
export const twistWords: Record<BlanketTwist["is"], { name: string; asks: string }> = {
  cat: {
    name: "The cat",
    asks: "It’s asleep on two of the numbers. Cloths slide under it, and you work out how many go there.",
  },
  ribbon: {
    name: "The ribbon",
    asks: "Two patches tied together move as one. Only the patches cover squares, not the ribbon.",
  },
  scissors: {
    name: "The scissors",
    asks: "The long cloth has to be cut in two, and you work out where. Tap a part to sew it back.",
  },
};

const shapeWords: Record<string, string> = {
  a: "2 squares wide and 2 tall",
  b: "3 squares wide and 2 tall",
  c: "2 squares wide and 3 tall",
  d: "3 squares wide and 1 tall",
  e: "1 square wide and 3 tall",
  f: "2 squares wide and 2 tall, without its top right one",
  g: "2 squares wide and 2 tall, without its top left one",
  i: "3 squares down, and 1 more at the right of the last",
  j: "3 squares across, and 1 more below the last",
  k: "a cross of 5 squares, 3 wide and 3 tall",
  p: "two patches on a ribbon, each 2 squares tall, with a column between them",
  q: "two patches on a ribbon, each 2 squares wide, with a row between them",
  r: "two patches on a ribbon, each 2 squares tall, with a column between them, the right one a row lower",
  s: "two patches on a ribbon, each 2 squares wide, with a row between them, the lower one a column further right",
  t: "two patches on a ribbon, 1 square, and at its right, past a column, 2 squares down",
  u: "two patches on a ribbon, 1 square, and below it, past a row, 2 squares across",
};

/** What screen readers say of a cloth: its shape, and where it lies or is held. */
export function clothWords(
  blanket: Blanket,
  laid: LaidCloths,
  index: number,
  held: Held | null,
): string {
  const cloth = clothsOf(blanket, laid.cut)[index] as Cloth;
  const name = `Cloth ${index + 1}, ${shapeWords[cloth.charAt(0)] ?? stripWords(cloth)}`;
  if (held?.index === index && !held.isLetGo) return `${name}, ${heldWords(blanket, laid, held)}`;
  const corner = laid.corners[index] ?? null;
  const where = corner === null ? "beside the board" : `on ${placeWords(blanket, corner)}`;
  return `${name}, ${where}${canBeSewn(blanket, laid, index) ? ", can be sewn back" : ""}`;
}

/** What screen readers say of a cloth that someone holds: where, and whether it fits there. */
export function heldWords(blanket: Blanket, laid: LaidCloths, { index, over }: Held): string {
  if (over === null) return "held off the board";
  const cant = cantCover(blanket, laid, index, over);
  const fits = cant.length === 0 ? "it fits" : `it doesn’t fit, ${cantWords(blanket, cant)}`;
  return `held over ${placeWords(blanket, over)}, ${fits}`;
}

/** What laying a cloth on a corner changed, or putting it beside the board for null. */
export function laidWords(
  blanket: Blanket,
  laid: LaidCloths,
  index: number,
  corner: number | null,
): string {
  const where =
    corner === null ? "back beside the board" : `laid on ${placeWords(blanket, corner)}`;
  return `Cloth ${index + 1} ${where}. ${toGoWords(blanket, laid)}`;
}

/** What cutting the long cloth so many squares along made of it. */
export function cutWords({ twist }: Blanket, along: number): string {
  const long = twist?.is === "scissors" ? lengthOfStrip(twist.long) : 0;
  return `Cut in two, one part ${countWords(along, "square")} long and the other ${long - along}`;
}

/** What a dotted line of the long cloth does. */
export function cutLineWords(along: number): string {
  return `Cut the long cloth after ${countWords(along, "square")}`;
}

/** How many squares still wait for cloths, and how many cloths are left. */
export function toGoWords(blanket: Blanket, laid: LaidCloths): string {
  const waiting = stillToCome(blanket, laid).filter((left) => left !== null && left > 0).length;
  const isCut = blanket.twist?.is !== "scissors" || laid.cut > 0;
  const beside = laid.corners.filter((corner) => corner === null).length;
  const cloths = `${countWords(beside, "cloth") || "no cloths"} left${isCut ? "" : " and the long one to cut"}`;
  if (waiting === 0) return `No square with a number waits for more, ${cloths}`;
  return `${countWords(waiting, "square")} ${waiting === 1 ? "waits" : "wait"} for more, ${cloths}`;
}

/** What screen readers say of a square: where it is, its number, and how many cloths it still waits
 *  for. */
export function squareWords(
  blanket: Blanket,
  left: readonly (number | null)[],
  square: number,
): string {
  const place = capital(placeWords(blanket, square));
  const number = Number(blanket.numbers[square]);
  const waits = left[square];
  if (number === 0) return `${place}: no square here`;
  if (waits === null || waits === undefined) {
    return `${place}: the cat is asleep here, so its number is unknown`;
  }
  if (waits < 0) return `${place}: ${number}, too many cloths`;
  return `${place}: ${number}, ${waits === 0 ? "done" : `${waits} still to come`}`;
}

/** What the page says once a blanket is finished. */
export const finishedWords = "The blanket is finished";

function stripWords(cloth: Cloth): string {
  return `a strip of ${countWords(lengthOfStrip(cloth), "square")} across`;
}

function placeWords(blanket: Blanket, square: number): string {
  const { x, y } = placeOnBoard(blanket, square);
  return `row ${y + 1}, column ${x + 1}`;
}

function cantWords(blanket: Blanket, squares: readonly number[]): string {
  const gaps = squares.filter((square) => blanket.numbers[square] === "0").length;
  const done = squares.length - gaps;
  return [
    done > 0 ? `${countWords(done, "square")} ${done === 1 ? "is" : "are"} done already` : "",
    gaps > 0 ? `there’s no square under ${gaps} of it` : "",
  ]
    .filter(Boolean)
    .join(", and ");
}

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
