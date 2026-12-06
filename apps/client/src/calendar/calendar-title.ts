import { daysBetween, firstDayOfWeek } from "@foyer/shared";
import { addDays, monthOf } from "../page/calendar-date";
import type { CalendarView } from "./calendar-view";

/** What the Calendar's title row says: its title, and the line under it. */
export type CalendarTitle = { title: string; subtitle: string };

/** How the Calendar names what it shows: a day as "Friday 4" over "December 2026"; this, next and
 *  last week by name over their days, "30 Nov – 6 Dec", written out on a `wide` screen, and other
 *  weeks by their days over their years; a month by its name over its year. */
export function calendarTitle(
  { span, date }: CalendarView,
  today: string,
  wide: boolean,
  locale?: string,
): CalendarTitle {
  if (span === "day") {
    const parts = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
    }).formatToParts(dateOf(date));
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((found) => found.type === type)?.value;
    return {
      title: `${part("weekday")} ${part("day")}`,
      subtitle: new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(
        dateOf(date),
      ),
    };
  }
  if (span === "month") {
    const month = dateOf(`${monthOf(date)}-01`);
    return {
      title: new Intl.DateTimeFormat(locale, { month: "long" }).format(month),
      subtitle: new Intl.DateTimeFormat(locale, { year: "numeric" }).format(month),
    };
  }
  const monday = firstDayOfWeek(date);
  const sunday = addDays(monday, 6);
  const [first, last] = [dateOf(monday), dateOf(sunday)];
  const acrossYears = first.getFullYear() !== last.getFullYear();
  const days = (withYears: boolean) => {
    const day = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: wide ? "long" : "short",
      ...(withYears ? { year: "numeric" } : null),
    });
    return `${day.format(first)} – ${day.format(last)}`;
  };
  const name = weekNames.get(daysBetween(firstDayOfWeek(today), monday) / 7);
  if (name) return { title: name, subtitle: days(acrossYears) };
  const year = new Intl.DateTimeFormat(locale, { year: "numeric" });
  return {
    title: days(false),
    subtitle: acrossYears ? `${year.format(first)} – ${year.format(last)}` : year.format(first),
  };
}

/** Whether the Calendar shows today: today's day, this week or this month. */
export function showsToday({ span, date }: CalendarView, today: string): boolean {
  if (span === "day") return date === today;
  if (span === "week") return firstDayOfWeek(date) === firstDayOfWeek(today);
  return monthOf(date) === monthOf(today);
}

const weekNames = new Map([
  [-1, "Last week"],
  [0, "This week"],
  [1, "Next week"],
]);

function dateOf(date: string): Date {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}
