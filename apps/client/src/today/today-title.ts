import { daysBetween } from "@foyer/shared";
import { calendarTitle } from "../calendar/calendar-title";

/** What the Calendar's title row says on a day, and how sentences say the day: by its `name`,
 *  such as "Tasks for today", and `when`, such as "Nothing to do on Friday 11". */
export type TodayTitle = { title: string; subtitle?: string; name: string; when: string };

/** How the Calendar names the `day` it shows: Today alone; Yesterday or Tomorrow over the day's
 *  date, such as "Thursday 3 December"; any other day by its weekday and number, such as "Friday
 *  11" over "December 2026". */
export function todayTitle(day: string, today: string, locale?: string): TodayTitle {
  const near = nearDays.get(daysBetween(today, day));
  if (near === "Today") return { title: near, name: "today", when: "today" };
  if (near) {
    const name = near.toLowerCase();
    return { title: near, subtitle: fullDay(day, locale), name, when: name };
  }
  const named = calendarTitle({ span: "day", date: day }, today, false, locale);
  return { ...named, name: named.title, when: `on ${named.title}` };
}

const nearDays = new Map([
  [-1, "Yesterday"],
  [0, "Today"],
  [1, "Tomorrow"],
]);

function fullDay(date: string, locale: string | undefined): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).formatToParts(new Date(year, month - 1, day));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value;
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}
