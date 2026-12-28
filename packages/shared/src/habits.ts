import { addDays, daysBetween } from "./dates";

/** How long someone has kept a habit up, worked out from the days they did it. */
export type HabitCount = {
  /** Days in a row, up to today, and weeks in a row with one day done. */
  days: number;
  weeks: number;
  /** The higher of the two, and which it is. Only 2 or more is worth showing. */
  number: number;
  unit: "days" | "weeks";
  /** Whether it's as high as it has ever been, once it was started over. */
  isLongest: boolean;
  /** How far along it is towards the last of the numbers its paint reaches further at, from 0
   *  to 1. */
  reach: number;
  /** Whether it's one of those numbers, so its paint reaches further than a day or a week before. */
  reachesFurther: boolean;
};

/** A piece of a day's square in the quilt: which of the day's habits it's for, whether it lies on top
 *  of the others, and its corners, within a square of 1 by 1 from its top left. */
export type QuiltPiece = {
  habit: number;
  isOnTop: boolean;
  corners: readonly (readonly [x: number, y: number])[];
};

/** The most habits a day's square has pieces for. */
export const quiltPiecesLimit = 8;

/** How long a habit has been kept up by `today`, from the days it was done, in any order. One missed
 *  day, or week, is let go, and two in a row end the count. Today and this week never count as
 *  missed. */
export function habitCount(days: Iterable<string>, today: string): HabitCount {
  const done = numbersOf(days, today);
  const last = dayNumber(today);
  const inDays = countsUpToNow(done, last);
  const inWeeks = countsUpToNow(new Set([...done].map(weekOf)), weekOf(last));
  const [daysNow, weeksNow] = [inDays.at(-1) ?? 0, inWeeks.at(-1) ?? 0];
  const unit = daysNow > weeksNow ? "days" : "weeks";
  const [counts, number] = unit === "days" ? [inDays, daysNow] : [inWeeks, weeksNow];
  return {
    days: daysNow,
    weeks: weeksNow,
    number,
    unit,
    isLongest: counts.length > 1 && number >= Math.max(...counts),
    reach: reachOf(number, furtherAt[unit]),
    reachesFurther: furtherAt[unit].includes(number),
  };
}

/** How deep a habit's colour is on each day it was done by `today`, from 0 to 1. It deepens a step
 *  for each day in a row, up to 12, and pales a little for each one missed. */
export function habitDepths(days: Iterable<string>, today: string): Map<string, number> {
  const depths = new Map<string, number>();
  let depth = 0;
  let before: number | null = null;
  for (const day of [...numbersOf(days, today)].sort((one, other) => one - other)) {
    const missed: number = before === null ? 0 : day - before - 1;
    depth = Math.min(deepest, Math.max(0, depth - missed * paler) + 1);
    depths.set(addDays(firstMonday, day), depth / deepest);
    before = day;
  }
  return depths;
}

/** The pieces of a day's square for the habits done on it: up to four share it as triangles, and the
 *  fifth to the eighth make a diamond on top. Every other square is mirrored, by its day alone, so
 *  that neighbouring days join into larger shapes. */
export function quiltPieces(day: string, habits: number): QuiltPiece[] {
  const number = dayNumber(day);
  const week = weekOf(number);
  const row = number - week * 7;
  const isMirrored = (week + (row >> 1)) % 2 !== 0;
  const isUpsideDown = row % 2 !== 0;
  const turned = ([x, y]: Corner): Corner => [isMirrored ? 1 - x : x, isUpsideDown ? 1 - y : y];
  const under = (squares[Math.min(habits, squares.length) - 1] ?? []).map((corners, habit) => ({
    habit,
    isOnTop: false,
    corners: habits === 1 ? corners : corners.map(turned),
  }));
  const over = Math.min(habits, quiltPiecesLimit) - squares.length;
  const onTop = (diamonds[over - 1] ?? []).map((corners, index) => ({
    habit: squares.length + index,
    isOnTop: true,
    corners,
  }));
  return [...under, ...onTop];
}

/** The Monday a day's week starts on. */
export function mondayOf(day: string): string {
  return addDays(firstMonday, weekOf(dayNumber(day)) * 7);
}

const firstMonday = "1970-01-05";

const deepest = 12;
const paler = 0.4;

const furtherAt = {
  days: [3, 7, 14, 30, 66, 100, 200, 365],
  weeks: [3, 8, 16, 26, 40, 52],
};

type Corner = readonly [x: number, y: number];
type Corners = readonly Corner[];

const topLeft: Corner = [0, 0];
const topRight: Corner = [1, 0];
const bottomRight: Corner = [1, 1];
const bottomLeft: Corner = [0, 1];
const middle: Corner = [0.5, 0.5];

const squares: readonly Corners[][] = [
  [[topLeft, topRight, bottomRight, bottomLeft]],
  [
    [topLeft, topRight, bottomLeft],
    [topRight, bottomRight, bottomLeft],
  ],
  [
    [topLeft, topRight, bottomLeft],
    [topRight, bottomRight, middle],
    [bottomRight, bottomLeft, middle],
  ],
  [
    [topLeft, topRight, middle],
    [topRight, bottomRight, middle],
    [bottomRight, bottomLeft, middle],
    [bottomLeft, topLeft, middle],
  ],
];

const left: Corner = [0.18, 0.5];
const top: Corner = [0.5, 0.18];
const right: Corner = [0.82, 0.5];
const bottom: Corner = [0.5, 0.82];

const diamonds: readonly Corners[][] = [
  [[top, right, bottom, left]],
  [
    [left, top, right],
    [left, bottom, right],
  ],
  [
    [left, top, right],
    [left, bottom, middle],
    [middle, bottom, right],
  ],
  [
    [left, top, middle],
    [middle, top, right],
    [left, bottom, middle],
    [middle, bottom, right],
  ],
];

function countsUpToNow(done: ReadonlySet<number>, last: number): number[] {
  if (done.size === 0) return [0];
  const counts: number[] = [];
  let [count, before] = [0, Math.min(...done)];
  for (const at of [...done].sort((one, other) => one - other)) {
    if (at - before > 2) {
      counts.push(count);
      count = 0;
    }
    count++;
    before = at;
  }
  counts.push(count);
  if (last - before > 2) counts.push(0);
  return counts;
}

function reachOf(number: number, marks: readonly number[]): number {
  const next = marks.findIndex((mark) => number < mark);
  if (next < 0) return 1;
  const [from, to] = [marks[next - 1] ?? 0, marks[next] ?? 0];
  return (next + (number - from) / (to - from)) / marks.length;
}

function numbersOf(days: Iterable<string>, today: string): Set<number> {
  return new Set([...days].filter((day) => day !== "" && day <= today).map(dayNumber));
}

function dayNumber(day: string): number {
  return daysBetween(firstMonday, day);
}

function weekOf(number: number): number {
  return Math.floor(number / 7);
}
