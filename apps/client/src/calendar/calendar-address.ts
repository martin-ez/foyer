import { daysIn } from "../page/calendar-date";
import type { CalendarSpan, CalendarView } from "./calendar-view";

/** Where the Calendar is: its span, and the day it's on, or null for today, which follows the
 *  clock past midnight. */
export type CalendarPlace = { span: CalendarSpan; date: string | null };

/** What the Calendar's address says after `/calendar`, such as `?span=week&date=2026-11-30`. */
export type CalendarParams = { span?: string; date?: string };

/** Where Foyer opens: the Calendar on today's day. */
export const onToday: CalendarPlace = { span: "day", date: null };

/** The address's parameters for `place`, leaving out what it says without them: a day, and
 *  today. */
export function calendarParams({ span, date }: CalendarPlace): CalendarParams {
  return {
    span: span === "day" ? undefined : span,
    date: date ?? undefined,
  };
}

/** The place the address's parameters name, as `calendarParams` writes them. A span or a date it
 *  doesn't know is read as a day and today. */
export function calendarPlaceFrom(params: {
  span?: string | string[];
  date?: string | string[];
}): CalendarPlace {
  const span = first(params.span);
  const date = first(params.date);
  return {
    span: span === "week" || span === "month" ? span : "day",
    date: date !== undefined && isDate(date) ? date : null,
  };
}

/** The place showing `view` while it's `today`: one on today keeps following the clock. */
export function calendarPlaceOf(view: CalendarView, today: string): CalendarPlace {
  return { span: view.span, date: view.date === today ? null : view.date };
}

/** Whether the parameters `a` and `b` name the same place. */
export function sameParams(a: CalendarParams, b: CalendarParams): boolean {
  return (a.span ?? "") === (b.span ?? "") && (a.date ?? "") === (b.date ?? "");
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isDate(date: string): boolean {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!found) return false;
  const [, , month = "", day = ""] = found;
  return (
    Number(month) >= 1 &&
    Number(month) <= 12 &&
    Number(day) >= 1 &&
    Number(day) <= daysIn(date.slice(0, 7))
  );
}
