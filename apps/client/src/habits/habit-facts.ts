import { type HabitCount, puzzleName } from "@foyer/shared";
import type { Hue } from "../design/colours";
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
    tickedBy: view.ticksOf(id).find(({ occurrence }) => occurrence === day)?.doneBy ?? null,
    deletedIn: endedAt ? monthInSentence(dayAt(Number(endedAt.seconds) * 1000), today) : null,
  };
}

/** The number a habit's row shows, with its unit and how far its paint reaches, or null while it's
 *  too low to. */
export function numberOf(
  view: HouseholdView,
  id: string,
  today: string,
): Pick<HabitCount, "number" | "unit" | "reach"> | null {
  const { number, unit, reach } = countOf(view, id, today);
  return number < leastShown ? null : { number, unit, reach };
}

/** What a habit's page says of how long it's been kept up, or null while its number is too low to
 *  show: beside the number, and under that. */
export function countSaid(
  view: HouseholdView,
  id: string,
  today: string,
): { number: number; reach: number; says: string; more: string[] } | null {
  const { number, unit, reach, isLongest, days, weeks, times } = countOf(view, id, today);
  if (number < leastShown) return null;
  const [other, what] = unit === "days" ? [weeks, "week"] : [days, "day"];
  return {
    number,
    reach,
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
