import { addDays, daysBetween } from "@foyer/shared";
import { type Block, endOf, togetherIn } from "./day-layout";

export const daysInWeek = 7;

/** How many days of a week show on a phone, or while something is open beside them on a narrow
 *  window. */
export const fewDays = 3;

const start = "2000-01-01";
const most = 3;
const mostInTight = 2;
const apart = 30;
const steps = { most: 0.3, together: 0.6 };

/** The days a week shows: from Monday to Sunday, or a few around `day`, which start at `from` for as
 *  long as that shows it. */
export function shownDays(day: string, from: string | null, isFew: boolean): string[] {
  const weekday = (new Date(`${day}T00:00Z`).getUTCDay() + 6) % 7;
  if (!isFew) return daysFrom(addDays(day, -weekday), daysInWeek);
  const stays = from !== null && from <= day && day <= addDays(from, fewDays - 1);
  return daysFrom(stays ? from : addDays(day, -1), fewDays);
}

/** Where a day lies among all days side by side, as a number that grows by one each day. */
export function placeOfDay(day: string): number {
  return daysBetween(start, day);
}

/** The day that lies at a place among all days. */
export function dayAt(place: number): string {
  return addDays(start, place);
}

function daysFrom(first: string, count: number): string[] {
  return Array.from({ length: count }, (_, by) => addDays(first, by));
}

type Timed = Pick<Block, "at" | "minutes" | "column" | "columns">;

/** Where something lies across its day, as shares of the day's width. One that `overlaps` lies over
 *  what starts before it, and one with `room` leaves some at the day's end to say there's more. */
export type Across = { left: number; width: number; overlaps: boolean; hasRoom: boolean };

/** How many things at the same time have no place, and when the first of them starts. */
export type More = { at: number; count: number };

/** Places what's at the hours of a day side by side, up to three, and counts the rest. In a `tight`
 *  week, what's more than that shows as two and the rest, and things that start well apart overlap,
 *  so each has more of its name in sight. */
export function acrossDay<Of extends Timed>(
  blocks: readonly Of[],
  isTight: boolean,
): { shown: (Of & Across)[]; more: More[] } {
  const sideBySide = ({ columns }: Timed) =>
    isTight && columns > most ? mostInTight : Math.min(most, columns);
  const shown = blocks.filter((block) => block.column < sideBySide(block));
  const more = togetherIn(blocks).flatMap((group) => {
    const hidden = group.filter((block) => block.column >= sideBySide(block));
    return hidden[0] ? [{ at: hidden[0].at, count: hidden.length }] : [];
  });
  return {
    shown: shown.map((block) => {
      const columns = sideBySide(block);
      const hasRoom = block.columns > most;
      const overlaps =
        isTight &&
        columns > 1 &&
        shown.every(
          (other) => other === block || !isTogether(block, other) || isApart(block, other),
        );
      const step = Math.min(steps.most, steps.together / columns);
      return {
        ...block,
        left: overlaps ? block.column * step : block.column / columns,
        width: overlaps ? 1 - block.column * step : 1 / columns,
        overlaps: overlaps && block.column > 0,
        hasRoom,
      };
    }),
    more,
  };
}

function isTogether(one: Timed, other: Timed): boolean {
  return one.at < endOf(other) && other.at < endOf(one);
}

function isApart(one: Timed, other: Timed): boolean {
  return Math.abs(one.at - other.at) >= apart;
}
