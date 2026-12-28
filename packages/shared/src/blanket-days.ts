import {
  type Blanket,
  type BlanketTwist,
  blanketTwists,
  type Cloth,
  clothsOf,
  lengthOfStrip,
  placeOnBoard,
  squaresOfCloth,
  squaresUnder,
} from "./blanket";
import { daysBetween } from "./dates";
import { type Below, randomNumbersFrom } from "./random-numbers";

/** Makes the blanket of a day, such as "2027-01-11", in small steps, the last of which gives it. The day
 *  alone decides it, so it's the same everywhere. It has exactly one answer, not counting cloths that
 *  look the same changing places, and someone who laid its cloths at random wherever they still fit
 *  would have to start so many times to finish it once: its hardness, which its weekday sets. */
export function* makeBlanketOf(day: string): Generator<undefined, Blanket> {
  const asks = asked(day);
  const below = randomNumbersFrom(`blanket${daysBetween(firstDay, day)}`);
  for (;;) {
    yield;
    const blanket = randomBlanket(asks, below);
    if (blanket && (yield* hasOneAnswerAsHardAs(blanket, asks.hardness))) return blanket;
  }
}

/** The blanket of a day, made all at once. */
export function blanketOf(day: string): Blanket {
  const making = makeBlanketOf(day);
  for (;;) {
    const { done, value } = making.next();
    if (done) return value;
  }
}

/** How many rows and columns the blanket of a day has, how many cloths, with the parts of a long one,
 *  and which twist, or null for none, which are known before it's made. */
export function blanketKindOf(day: string): {
  size: number;
  cloths: number;
  twist: BlanketTwist["is"] | null;
} {
  const { size, cloths, long, twist } = asked(day);
  return { size, cloths: cloths + (long > 0 ? 2 : 0), twist };
}

type Asked = {
  size: number;
  cloths: number;
  /** How many squares long the cloth to cut is, or 0. */
  long: number;
  twist: BlanketTwist["is"] | null;
  hardness: readonly [least: number, most: number];
};

function asked(day: string): Asked {
  const number = daysBetween(firstMonday, day);
  const week = Math.floor(number / 7);
  const { twistTurn, withScissors, ...others } = weekdays[number - week * 7] as WeekdayBlanket;
  const twist = twistTurn === null ? null : blanketTwists[(twistTurn + week * 5) % 3];
  const cut = twist === "scissors" && withScissors ? withScissors : { long: 0 };
  return { ...others, ...cut, twist: twist ?? null };
}

const firstDay = "1970-01-01";
const firstMonday = "1969-12-29";

type WeekdayBlanket = Pick<Asked, "size" | "cloths" | "hardness"> & {
  twistTurn: number | null;
  withScissors?: Pick<Asked, "cloths" | "long">;
};

const weekdays: readonly WeekdayBlanket[] = [
  { size: 4, cloths: 5, twistTurn: null, hardness: [4, 14] },
  { size: 4, cloths: 5, twistTurn: 0, hardness: [8, 25], withScissors: { cloths: 3, long: 5 } },
  { size: 5, cloths: 6, twistTurn: 1, hardness: [22, 50], withScissors: { cloths: 4, long: 6 } },
  { size: 5, cloths: 7, twistTurn: null, hardness: [45, 90] },
  { size: 5, cloths: 7, twistTurn: 2, hardness: [60, 120], withScissors: { cloths: 4, long: 6 } },
  { size: 5, cloths: 7, twistTurn: 3, hardness: [90, 170], withScissors: { cloths: 5, long: 6 } },
  { size: 5, cloths: 8, twistTurn: 4, hardness: [140, 300], withScissors: { cloths: 5, long: 6 } },
];

const plainShapes = [..."abcdefgijk"];
const tiedShapes = [..."pqrstu"];
const mostOnSquare = 4;
/** The most of the board that can be gaps, in hundredths. */
const mostGaps = 35;
const fewestUnderCat = 3;

/** The next blanket that the random numbers give, or null when its board isn't a good one. */
function randomBlanket({ size, cloths: count, long, twist }: Asked, below: Below): Blanket | null {
  const cloths = randomCloths(count, twist === "ribbon", below);
  const stripes = long > 0 ? stripesFrom(below) : "-";
  const strip = (length: number) => `${length}${stripes}` as Cloth;
  const cut = long > 0 ? 1 + below(long - 1) : 0;
  const laid = long > 0 ? [...cloths, strip(cut), strip(long - cut)] : cloths;
  const numbers: number[] = new Array(size * size).fill(0);
  for (const cloth of laid) {
    const places = placesOf(size, cloth);
    for (const square of places[below(places.length)] as readonly number[]) {
      numbers[square] = (numbers[square] as number) + 1;
    }
  }
  if (!isGoodBoard(size, numbers)) return null;
  const blanket = { size, numbers: numbers.join(""), cloths };
  switch (twist) {
    case "cat": {
      const left = below(size * size);
      const isThere = canSleepOn(size, numbers, left);
      return isThere ? { ...blanket, twist: { is: twist, squares: [left, left + 1] } } : null;
    }
    case "scissors":
      return { ...blanket, twist: { is: twist, long: strip(long) } };
    default:
      return { ...blanket, twist: twist && { is: twist } };
  }
}

function randomCloths(count: number, hasRibbon: boolean, below: Below): Cloth[] {
  const cloths: Cloth[] = [];
  while (cloths.length < count) {
    const shape = plainShapes[below(plainShapes.length)] as string;
    const alike = cloths.filter((cloth) => cloth.startsWith(shape));
    if (alike.length < 2) cloths.push(`${shape}${stripesFrom(below)}` as Cloth);
  }
  if (hasRibbon) {
    const shape = tiedShapes[below(tiedShapes.length)];
    cloths[0] = `${shape}${stripesFrom(below)}` as Cloth;
  }
  return cloths.sort(
    (one, other) =>
      squaresOfCloth(other).length - squaresOfCloth(one).length ||
      (one < other ? -1 : one > other ? 1 : 0),
  );
}

function stripesFrom(below: Below): "-" | "|" {
  return below(2) === 0 ? "-" : "|";
}

function placesOf(size: number, cloth: Cloth): number[][] {
  return Array.from({ length: size * size }, (_, square) => placeOnBoard({ size }, square))
    .map((corner) => squaresUnder({ size }, cloth, corner))
    .filter((under) => under !== null);
}

function isGoodBoard(size: number, numbers: readonly number[]): boolean {
  const gaps = numbers.filter((number) => number === 0).length;
  const isLowEnough = Math.max(...numbers) <= mostOnSquare;
  return isLowEnough && gaps * 100 <= size * size * mostGaps && isInOnePiece(size, numbers);
}

function isInOnePiece(size: number, numbers: readonly number[]): boolean {
  const reached = new Set([numbers.findIndex((number) => number > 0)]);
  for (const square of reached) {
    const { x, y } = placeOnBoard({ size }, square);
    const beside = [
      x > 0 ? square - 1 : -1,
      x < size - 1 ? square + 1 : -1,
      y > 0 ? square - size : -1,
      y < size - 1 ? square + size : -1,
    ];
    for (const next of beside) if ((numbers[next] ?? 0) > 0) reached.add(next);
  }
  return reached.size === numbers.filter((number) => number > 0).length;
}

function canSleepOn(size: number, numbers: readonly number[], left: number): boolean {
  const [one = 0, other = 0] = numbers.slice(left, left + 2);
  const isBesideAnother = left % size < size - 1 && one > 0 && other > 0;
  return isBesideAnother && one + other >= fewestUnderCat;
}

/** What's certain, as a whole number that chances are shares of. */
const certain = 2 ** 40;

/** How many times a cloth is tried somewhere before a blanket is given up. */
const mostTries = 200_000;
const triesInStep = 100;

function* hasOneAnswerAsHardAs(
  blanket: Blanket,
  [least, most]: Asked["hardness"],
): Generator<undefined, boolean> {
  let [answers, chance] = [0, 0];
  for (const { cloths, share } of waysToCut(blanket)) {
    const found = yield* answersWith(blanket, cloths);
    answers += found.answers;
    chance += Math.floor((found.chance * share.of) / share.in);
    if (answers > 1) return false;
  }
  if (answers !== 1 || chance === 0) return false;
  const hardness = Math.floor(certain / chance);
  return hardness >= least && hardness <= most;
}

/** The cloths to lay for each place where the long one can be cut, and which share of all those places
 *  it is. Cutting it as far from its other end gives the same two parts. */
function waysToCut(blanket: Blanket) {
  const { twist } = blanket;
  if (twist?.is !== "scissors") return [{ cloths: blanket.cloths, share: { of: 1, in: 1 } }];
  const long = lengthOfStrip(twist.long);
  return Array.from({ length: Math.floor(long / 2) }, (_, index) => ({
    cloths: clothsOf(blanket, index + 1),
    share: { of: (index + 1) * 2 === long ? 1 : 2, in: long - 1 },
  }));
}

/** How many answers there are with some cloths, up to two, and the chance of coming to one by laying
 *  them in their order, each at random wherever it still fits. */
function* answersWith(
  blanket: Blanket,
  cloths: readonly Cloth[],
): Generator<undefined, { answers: number; chance: number }> {
  const left = [...blanket.numbers].map(Number);
  const hidden = blanket.twist?.is === "cat" ? blanket.twist.squares : [];
  const isHidden = left.map((_, square) => hidden.some((under) => under === square));
  const places = cloths.map((cloth) => placesOf(blanket.size, cloth));
  const laid: { fits: number[]; next: number; chance: number }[] = [];
  let [answers, chance, tries] = [0, 0, 0];

  const goOn = (cloth: number, from: number, chanceSoFar: number) => {
    tries++;
    const ofCloth = places[cloth];
    if (!ofCloth) {
      if (left.some((number, square) => number > 0 && !isHidden[square])) return;
      answers++;
      chance += chanceSoFar;
      return;
    }
    const fits: number[] = [];
    for (let place = from; place < ofCloth.length; place++) {
      const under = ofCloth[place] as number[];
      if (under.every((square) => (left[square] as number) > 0 || isHidden[square])) {
        fits.push(place);
      }
    }
    laid.push({ fits, next: 0, chance: Math.floor(chanceSoFar / Math.max(1, fits.length)) });
  };
  const add = (cloth: number, place: number, by: 1 | -1) => {
    for (const square of (places[cloth] as number[][])[place] as number[]) {
      left[square] = (left[square] as number) + by;
    }
  };

  goOn(0, 0, certain);
  for (let last = laid.at(-1); last; last = laid.at(-1)) {
    const cloth = laid.length - 1;
    if (last.next > 0) add(cloth, last.fits[last.next - 1] as number, 1);
    const place = last.fits[last.next++];
    if (place === undefined) {
      laid.pop();
      continue;
    }
    add(cloth, place, -1);
    goOn(cloth + 1, cloths[cloth + 1] === cloths[cloth] ? place : 0, last.chance);
    if (answers > 1 || tries > mostTries) return { answers: 2, chance: 0 };
    if (tries % triesInStep === 0) yield;
  }
  return { answers, chance };
}
