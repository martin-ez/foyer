import { addDays, addMonths, type DatedItem, timeOf } from "@foyer/shared";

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

type Days = Pick<DatedItem, "first" | "last">;

/** Where a bar lies among the days of a week: the first and the last it's over, counted from 0, and
 *  how many bars are above it. It `goesOn` before or after when the week doesn't have all of it. */
export type Lane = {
  from: number;
  to: number;
  lane: number;
  goesOn: { before: boolean; after: boolean };
};

/** The bars of `dates` that last several days in a week, or in fewer days, each as high as the ones
 *  before it let it, the first to start on top, and the longest of those. Those on the same days are
 *  as `dates` has them. When only some of the days are `inSight`, the bars over those go first. */
export function lanesIn<Dated extends Days>(
  week: readonly string[],
  dates: readonly Dated[],
  inSight: readonly string[] = week,
): (Lane & { date: Dated })[] {
  const [monday = "", sunday = ""] = [week[0], week.at(-1)];
  const isOver = ({ first, last }: Dated, days: readonly string[]) =>
    first <= (days.at(-1) ?? "") && last >= (days[0] ?? "");
  const lasting = dates
    .filter((date) => isOver(date, week))
    .sort((one, other) => compare(one.first, other.first) || compare(other.last, one.last));
  const isSeen = (date: Dated) => isOver(date, inSight);
  const lanes: Dated[][] = [];
  const laneOf = new Map<Dated, number>();
  for (const date of [...lasting.filter(isSeen), ...lasting.filter((each) => !isSeen(each))]) {
    const free = lanes.findIndex((lane) => lane.every((other) => !isTogether(date, other)));
    const lane = free < 0 ? lanes.length : free;
    lanes[lane] = [...(lanes[lane] ?? []), date];
    laneOf.set(date, lane);
  }
  return lasting.map((date) => ({
    date,
    from: Math.max(0, week.indexOf(date.first)),
    to: date.last > sunday ? week.length - 1 : week.indexOf(date.last),
    lane: laneOf.get(date) ?? 0,
    goesOn: { before: date.first < monday, after: date.last > sunday },
  }));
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

/** Orders what's at an hour of the same day by when it starts. */
export function byTime(one: Pick<DatedItem, "shown">, other: Pick<DatedItem, "shown">): number {
  return compare(timeOf(one.shown.starts), timeOf(other.shown.starts));
}

function isTogether(one: Days, other: Days): boolean {
  return one.first <= other.last && other.first <= one.last;
}

function compare(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
