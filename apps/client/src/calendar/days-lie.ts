import type { DayFacts } from "./day-facts";
import { firstHourOf } from "./day-layout";
import { type Lane, lanesIn, lanesOver } from "./month-layout";
import { fewDays } from "./week-layout";

type OfDay = Pick<DayFacts, "firstHour"> & { day: string };

/** How days side by side lie with some of them in sight: the bars over all of them, how many lanes of
 *  those reach over each, how tall the room above the hours is, and which hour is first. */
export type DaysLie<Dated> = {
  bars: (Lane & { date: Dated })[];
  lanes: number[];
  tall: number;
  firstHour: number;
};

/** How `days` lie with a few of them in sight, from the one at `from` on. The room above the hours
 *  and the first of those fit the ones in sight: `tallOf` says how tall what a day has there is, with
 *  so many lanes of bars over it. */
export function daysLie<Day extends OfDay, Dated extends { first: string; last: string }>(
  { days, lasting }: { days: readonly Day[]; lasting: readonly Dated[] },
  from: number,
  tallOf: (day: Day, lanes: number) => number,
): DaysLie<Dated> {
  const isSeen = (_: unknown, index: number) => from <= index && index < from + fewDays;
  const seen = days.filter(isSeen);
  const names = days.map(({ day }) => day);
  const bars = lanesIn(names, lasting, names.filter(isSeen));
  const lanes = days.map((_, index) => lanesOver(index, bars));
  return {
    bars,
    lanes,
    tall: Math.max(0, ...days.map((day, index) => tallOf(day, lanes[index] ?? 0)).filter(isSeen)),
    firstHour: Math.min(firstHourOf([]), ...seen.map(({ firstHour }) => firstHour)),
  };
}

/** The days to draw, as the places of the first of them and of the one after the last: the few from
 *  `at` on, which are in sight, and as many on each side of those from `ready` on. */
export function daysAround(at: number, ready: number | null): [number, number] {
  if (ready === null || Math.abs(at - ready) > 2 * fewDays) return [at, at + fewDays];
  return [Math.min(at, ready - fewDays), Math.max(at, ready + fewDays) + fewDays];
}

/** Where what a bar says goes as the days move, from its own place on, so that it stays in sight for
 *  as long as any of the bar is: as a track of the day that's first in sight. The bar starts `left`
 *  points after the start of the day at `from`, and at least `least` points of it stay in sight. */
export function wordsStayIn(
  { from, left, width }: { from: number; left: number; width: number },
  dayWide: number,
  least: number,
): { at: number[]; is: number[] } {
  const start = from + left / dayWide;
  const most = Math.max(0, width - least);
  return { at: [start, start + most / dayWide], is: [0, most] };
}
