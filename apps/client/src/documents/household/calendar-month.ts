import { monthOf } from "@foyer/shared/documents";
import { Store } from "../frame/store";

/** The month the calendar is open at, by its first day, or null for the month of today. */
export const calendarMonth = new Store<string | null>(null);

/** The first day of the month a day is in, which is what the calendar knows a month by. */
export function firstOf(day: string): string {
  return `${monthOf(day)}-01`;
}
