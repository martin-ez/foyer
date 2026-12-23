import { monthOf } from "@foyer/shared/documents";
import { Store } from "../frame/store";

/** The day the calendar is open at, or null for today, and the first of the three days it showed
 *  last, for as long as it still shows them. */
export type CalendarAt = { day: string | null; from: string | null };

export const calendarAt = new Store<CalendarAt>({ day: null, from: null });

/** Whether the calendar shows a week or a month on a wide screen. */
export const calendarShows = new Store<"week" | "month">("week");

/** Opens the calendar at a day. Of three days, it starts at `from` if that still shows the day. */
export function showCalendarAt(day: string, today: string, from: string | null = null) {
  const next = { day: day === today ? null : day, from };
  const now = calendarAt.get();
  if (now.day !== next.day || now.from !== next.from) calendarAt.set(next);
}

/** The first day of the month a day is in, which is what a month goes by. */
export function firstOf(day: string): string {
  return `${monthOf(day)}-01`;
}
