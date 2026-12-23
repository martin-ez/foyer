import { type DatedItem, lengthOf, minutesOf, timeOf, usualLength } from "@foyer/shared/documents";

const wholeDay = 24 * 60;
const usualFirstHour = 7;
const shortest = 25;

/** How far apart the places are that something held over the hours can go to, in minutes. */
export const step = 15;

/** Something at an hour of a day: how many minutes into it, how long it lasts, and which of how many
 *  columns it takes beside what's there at the same time. */
export type Block<Dated = DatedItem> = {
  date: Dated;
  at: number;
  minutes: number;
  column: number;
  columns: number;
};

/** The blocks of what has an hour on a day, the first to start first. */
export function blocksOf<Dated extends Pick<DatedItem, "shown">>(
  dates: readonly Dated[],
): Block<Dated>[] {
  const blocks = dates.map((date) => ({
    date,
    at: minutesOf(timeOf(date.shown.starts)),
    minutes: lengthOf(date.shown) ?? usualLength,
    column: 0,
    columns: 1,
  }));
  blocks.sort((one, other) => one.at - other.at || endOf(other) - endOf(one));
  for (const group of togetherIn(blocks)) {
    const placed: Block<Dated>[] = [];
    for (const block of group) {
      const taken = placed.filter((other) => endOf(other) > block.at).map(({ column }) => column);
      while (taken.includes(block.column)) block.column += 1;
      placed.push(block);
    }
    const columns = Math.max(...group.map(({ column }) => column)) + 1;
    for (const block of group) block.columns = columns;
  }
  return blocks;
}

type Lasting = Pick<Block, "at" | "minutes">;

/** Parts blocks, the first to start first, into those that share the width of their day: each is at
 *  the same time as another of its group. */
export function togetherIn<Of extends Lasting>(blocks: readonly Of[]): Of[][] {
  const groups: Of[][] = [];
  let until = 0;
  for (const block of blocks) {
    const group = groups.at(-1);
    if (group && block.at < until) group.push(block);
    else groups.push([block]);
    until = Math.max(until, endOf(block));
  }
  return groups;
}

/** When a block ends, in minutes, as tall as the shortest is drawn. */
export function endOf({ at, minutes }: Lasting): number {
  return at + Math.max(minutes, shortest);
}

/** The hour a day's timeline starts at: 7:00, or an earlier one with something at it. */
export function firstHourOf(blocks: readonly Pick<Block, "at">[]): number {
  return Math.min(usualFirstHour, ...blocks.map(({ at }) => Math.floor(at / 60)));
}

/** When something new starts at a place someone touched on the timeline, in minutes: at the half hour
 *  it's in. */
export function startAt(minutes: number): number {
  return Math.min(wholeDay - 30, Math.max(0, Math.floor(minutes / 30) * 30));
}

/** When something starts, held so that it would start `minutes` into the day, on a timeline that
 *  starts at `firstHour`. */
export function heldStart(minutes: number, firstHour: number, by = step): number {
  return Math.min(wholeDay - by, Math.max(firstHour * 60, Math.round(minutes / by) * by));
}

/** How long something that starts `at` lasts once its lower edge is held `minutes` into the day. It
 *  ends that day. */
export function heldLength(at: number, minutes: number): number {
  return Math.min(wholeDay - at, Math.max(step, Math.round((minutes - at) / step) * step));
}
