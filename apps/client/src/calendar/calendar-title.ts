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
    return {
      title: dayTitle(date, locale),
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
  const acrossYears = monday.slice(0, 4) !== addDays(monday, 6).slice(0, 4);
  const name = weekNames.get(daysBetween(firstDayOfWeek(today), monday) / 7);
  if (name) return { title: name, subtitle: weekDays(date, wide, acrossYears, locale) };
  const year = new Intl.DateTimeFormat(locale, { year: "numeric" });
  const [first, last] = [dateOf(monday), dateOf(addDays(monday, 6))];
  return {
    title: weekDays(date, wide, false, locale),
    subtitle: acrossYears ? `${year.format(first)} – ${year.format(last)}` : year.format(first),
  };
}

/** A day by its weekday and number, such as "Friday 4", as the Calendar names it. */
export function dayTitle(date: string, locale?: string): string {
  const parts = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric" }).formatToParts(
    dateOf(date),
  );
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value;
  return `${part("weekday")} ${part("day")}`;
}

/** The days of the week `date` falls in, from its Monday to its Sunday, such as "30 Nov – 6 Dec",
 *  with the months written out on a `wide` screen and the years `withYears`. */
export function weekDays(date: string, wide: boolean, withYears = false, locale?: string): string {
  const monday = firstDayOfWeek(date);
  const day = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: wide ? "long" : "short",
    ...(withYears ? { year: "numeric" } : null),
  });
  return `${day.format(dateOf(monday))} – ${day.format(dateOf(addDays(monday, 6)))}`;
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
