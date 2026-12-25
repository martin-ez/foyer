import { addDays } from "@foyer/shared";
import type { Design } from "../design/design";
import { widthIn } from "../design/fitting";
import { weekdayOf } from "../household/date-words";
import { daysInWeek } from "./week-layout";

/** How the days above a week say which they are: by how many letters of their names, and whether
 *  those are above the numbers, in place of beside them. */
export type DayNames = { letters: number; isAbove: boolean };

/** How the days from `first` on say which they are, all in the same way, with `room` for each and
 *  `between` a number and a name beside it: with as much of their names as fits, down to the first
 *  letter, or above their numbers once not even that fits beside them. */
export function dayNamesIn(
  first: string,
  room: number,
  between: number,
  { weekDay, inWeek }: Pick<Design["text"], "weekDay" | "inWeek">,
): DayNames {
  const days = Array.from({ length: daysInWeek }, (_, by) => addDays(first, by));
  const lengths = [3, 2, 1];
  const fits = (letters: number, isAbove: boolean) =>
    days.every((day) => {
      const name = widthIn(weekdayOf(day).slice(0, letters), inWeek);
      return (isAbove ? 0 : widthIn(numberOf(day), weekDay) + between) + name <= room;
    });
  for (const isAbove of [false, true]) {
    const letters = lengths.find((length) => fits(length, isAbove));
    if (letters) return { letters, isAbove };
  }
  return { letters: 1, isAbove: true };
}

/** What days say of how many tasks each has to do, all in the same way, with `room` for each: that
 *  they're to do, or only how many once that doesn't fit on one of them. A day without any says
 *  nothing. */
export function toDoIn(
  counts: readonly number[],
  room: number,
  { inWeek }: Pick<Design["text"], "inWeek">,
): string[] {
  const all = counts.map((count) => (count > 0 ? `${count} to do` : ""));
  const fits = all.every((words) => widthIn(words, inWeek) <= room);
  return fits ? all : counts.map((count) => (count > 0 ? String(count) : ""));
}

/** The number of a day in its month. */
export function numberOf(day: string): string {
  return String(Number(day.slice(8)));
}
