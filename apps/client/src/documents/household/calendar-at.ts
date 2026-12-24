import { monthOf } from "@foyer/shared/documents";
import { Store } from "../frame/store";

/** The day the calendar is open at, or null for today, and the first of the three days it showed
 *  last, for as long as it still shows them. */
export type CalendarAt = { day: string | null; from: string | null };

export const calendarAt = new Store<CalendarAt>({ day: null, from: null });

/** What the calendar can show. */
export type CalendarShows = "week" | "month";

/** What someone chose for the calendar to show, or null until they do. */
export const calendarShows = new Store<CalendarShows | null>(null);

/** Opens the calendar at a day. Of three days, it starts at `from` if that still shows the day. */
export function showCalendarAt(day: string, today: string, from: string | null = null) {
  const next = { day: day === today ? null : day, from };
  const now = calendarAt.get();
  if (now.day !== next.day || now.from !== next.from) calendarAt.set(next);
}

/** Opens the calendar at the month a day is in: at today when that's this month, or else at its
 *  first day. */
export function showMonthOf(day: string, today: string) {
  const month = firstOf(day);
  showCalendarAt(month === firstOf(today) ? today : month, today);
}

/** The first day of the month a day is in, which is what a month goes by. */
export function firstOf(day: string): string {
  return `${monthOf(day)}-01`;
}
