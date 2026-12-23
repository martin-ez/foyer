/** A day as the new app says it, by the date of the browser that runs the checks. */
export type DayWords = { iso: string; title: string; long: string; month: string };

/** The day so many days from today, or before it. */
export function dayFromNow(days: number): DayWords {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return wordsOf(day);
}

/** A day in words. */
export function wordsOf(day: Date): DayWords {
  const words = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", options).format(day);
  const two = (part: number) => String(part).padStart(2, "0");
  return {
    iso: `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`,
    title: `${words({ weekday: "long" })} ${day.getDate()}`,
    long: `${words({ weekday: "long" })} ${day.getDate()} ${words({ month: "long" })}`,
    month: words({ month: "long" }),
  };
}

/** The seven days of a week, from Monday, so many weeks from this one. */
export function weekFromNow(weeks: number): DayWords[] {
  const weekday = (new Date().getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, day) => dayFromNow(weeks * 7 + day - weekday));
}
