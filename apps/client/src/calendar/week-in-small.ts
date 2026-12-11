import { firstDayOfWeek } from "@foyer/shared";
import { addDays, monthOf } from "../page/calendar-date";

/** A day of the week in small: its number, whether it's today, gone by or in another month than the
 *  list's day, and how many stickers its column shows. */
export type WeekDay = {
  date: string;
  today: boolean;
  past: boolean;
  faint: boolean;
  stickers: number;
};

/** The days of the week `date` falls in, in small, while it's `today`, with how many tasks and
 *  events `countOn` finds on each. */
export function weekInSmall(
  date: string,
  today: string,
  countOn: (date: string) => number,
): WeekDay[] {
  const monday = firstDayOfWeek(date);
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(monday, index);
    return {
      date: day,
      today: day === today,
      past: day < today,
      faint: monthOf(day) !== monthOf(date),
      stickers: countOn(day),
    };
  });
}
