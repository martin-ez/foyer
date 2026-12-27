import { type HabitCount, puzzleName } from "@foyer/shared";
import type { Hue } from "../design/colours";
import type { PaintedCount } from "../design/habit-paint";
import type { ItemIcon } from "../design/item-icons";
import { dayAt } from "../household/clock";
import { countWords, monthName } from "../household/date-words";
import { hueOfItem, iconOf } from "../household/item-facts";
import type { HouseholdView } from "../household/view";
import { countOf } from "./quilt";

/** What the pages of Habits show of a habit on a day. */
export type HabitFacts = {
  id: string;
  name: string;
  hue: Hue;
  icon: ItemIcon | null;
  /** How many days or weeks in a row they've done it by today. */
  number: number;
  /** The member who did it that day, or null. */
  tickedBy: string | null;
  /** When it was deleted, such as "November", or null while it goes on. */
  deletedIn: string | null;
};

/** What the pages of Habits show of a habit on a day, or null once it's gone. */
export function habitFacts(
  view: HouseholdView,
  id: string,
  { day, today }: { day: string; today: string },
): HabitFacts | null {
  const item = view.item(id);
  if (!item?.habit) return null;
  const { endedAt, puzzle } = item.habit;
  return {
    id,
    name: puzzle ? puzzleName : item.title,
    hue: hueOfItem(view, item),
    icon: puzzle ? "puzzle" : iconOf(item),
    number: countOf(view, id, today).number,
    tickedBy: view.ticksOf(id).find(({ occurrence }) => occurrence === day)?.doneBy ?? null,
    deletedIn: endedAt ? monthInSentence(dayAt(Number(endedAt.seconds) * 1000), today) : null,
  };
}

/** The number a habit's row shows, with its unit, or null while it's too low to. */
export function numberOf(
  view: HouseholdView,
  id: string,
  today: string,
): Pick<HabitCount, "number" | "unit"> | null {
  const { number, unit } = countOf(view, id, today);
  return number < leastShown ? null : { number, unit };
}

/** What the paint of a habit follows, from the first day it's done, or null while it has none: until
 *  it's done `today`, and once it's deleted. */
export function paintedCountOf(
  view: HouseholdView,
  id: string,
  today: string,
): PaintedCount | null {
  const isDone = view.ticksOf(id).some(({ occurrence }) => occurrence === today);
  if (!isDone || view.item(id)?.habit?.endedAt) return null;
  const { number, reach, reachesFurther } = countOf(view, id, today);
  return { number, reach, reachesFurther };
}

/** What a habit's page says of how long it's been kept up, or null while its number is too low to
 *  show: beside the number, and under that. */
export function countSaid(
  view: HouseholdView,
  id: string,
  today: string,
): { number: number; says: string; more: string[] } | null {
  const { number, unit, isLongest, days, weeks, times } = countOf(view, id, today);
  if (number < leastShown) return null;
  const [other, what] = unit === "days" ? [weeks, "week"] : [days, "day"];
  return {
    number,
    says: isLongest ? `${unit}, your longest yet` : unit,
    more: [
      ...(other < leastShown ? [] : [`${countWords(other, what)} in a row`]),
      `${countWords(times, "time")} in all`,
    ],
  };
}

function monthInSentence(day: string, today: string): string {
  const { name, beside } = monthName(day, today);
  return beside ? `${name} ${beside}` : name;
}

const leastShown = 2;
