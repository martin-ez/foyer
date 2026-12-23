import { addDays, addMonths, type DatedItem } from "@foyer/shared/documents";

/** The weeks a month is in, from Monday, with the days of the months around it that fill them. */
export function weeksOf(month: string): string[][] {
  const weekday = (new Date(`${month}T00:00Z`).getUTCDay() + 6) % 7;
  const weeks: string[][] = [];
  const end = addMonths(month, 1);
  for (let monday = addDays(month, -weekday); monday < end; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, by) => addDays(monday, by)));
  }
  return weeks;
}

/** Where a bar lies among the days of a week: the first and the last it's over, counted from 0, and
 *  how many bars are above it. It `goesOn` before or after when the week doesn't have all of it. */
export type Lane = {
  from: number;
  to: number;
  lane: number;
  goesOn: { before: boolean; after: boolean };
};

/** The bars of what lasts several days in a week, each as high as the ones before it let it, the
 *  first to start on top, and the longest of those. */
export function lanesIn(
  week: readonly string[],
  dates: readonly DatedItem[],
): (Lane & { date: DatedItem })[] {
  const [monday = "", sunday = ""] = [week[0], week.at(-1)];
  const lasting = dates
    .filter(({ place, first, last }) => place === "days" && first <= sunday && last >= monday)
    .sort(
      (one, other) =>
        compare(one.first, other.first) ||
        compare(other.last, one.last) ||
        compare(one.item.id, other.item.id),
    );
  const ends: number[] = [];
  return lasting.map((date) => {
    const from = Math.max(0, week.indexOf(date.first));
    const to = date.last > sunday ? week.length - 1 : week.indexOf(date.last);
    const free = ends.findIndex((end) => end < from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    return {
      date,
      from,
      to,
      lane,
      goesOn: { before: date.first < monday, after: date.last > sunday },
    };
  });
}

/** How many lanes of bars reach over a day of a week, counted from 0. */
export function lanesOver(day: number, bars: readonly Lane[]): number {
  return bars.reduce(
    (most, { from, to, lane }) => (from <= day && day <= to ? Math.max(most, lane + 1) : most),
    0,
  );
}

/** How many of `count` names a day has room for, when it has room for `room` lines. When they don't
 *  all fit, the last line says how many more there are. */
export function namesThatFit(count: number, room: number): number {
  return count <= room ? count : Math.max(0, room - 1);
}

function compare(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
