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
  const endOf = ({ at, minutes }: Block<Dated>) => at + Math.max(minutes, shortest);
  blocks.sort((one, other) => one.at - other.at || endOf(other) - endOf(one));
  let together: Block<Dated>[] = [];
  let until = 0;
  const share = () => {
    const columns = Math.max(0, ...together.map(({ column }) => column)) + 1;
    for (const block of together) block.columns = columns;
  };
  for (const block of blocks) {
    if (block.at >= until) {
      share();
      together = [];
      until = 0;
    }
    const taken = together.filter((other) => endOf(other) > block.at).map(({ column }) => column);
    while (taken.includes(block.column)) block.column += 1;
    together.push(block);
    until = Math.max(until, endOf(block));
  }
  share();
  return blocks;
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
