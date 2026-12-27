import { type HabitCount, habitCount, habitDepths, puzzleName } from "@foyer/shared";
import type { Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Hue } from "../design/colours";
import { longDayWords } from "../household/date-words";
import { hueOfItem } from "../household/item-facts";
import type { HouseholdView } from "../household/view";

/** A habit someone did at least once, with how deep its colour is on each of those days. */
export type QuiltedHabit = {
  id: string;
  name: string;
  hue: Hue;
  depths: ReadonlyMap<string, number>;
};

/** The habits in someone's quilt by `today`, in the order they made them, those they deleted and the
 *  daily puzzle too, so that the pieces of a day never change places. */
export function quiltOf(view: HouseholdView, today: string): QuiltedHabit[] {
  const { habits, puzzle } = view;
  const rows = habits ? view.rowsIn(habits.id) : [];
  const items = rows.flatMap((row) => (row.is === "item" && row.item.habit ? [row.item] : []));
  return [...(puzzle ? [puzzle] : []), ...items]
    .map((item) => ({
      id: item.id,
      name: (item === puzzle ? puzzleName : item.title) || "No name",
      hue: hueOfItem(view, item),
      depths: knownOf(view.ticksOf(item.id), today).depths,
    }))
    .filter(({ depths }) => depths.size > 0)
    .sort((one, other) => (one.id < other.id ? -1 : 1));
}

/** Those of the habits that were done on a day. */
export function doneOn(quilt: readonly QuiltedHabit[], day: string): QuiltedHabit[] {
  return quilt.filter(({ depths }) => depths.has(day));
}

/** What a day of the quilt says, such as "Thursday 5 November: Read and Stretch". */
export function quiltDayWords(quilt: readonly QuiltedHabit[], day: string): string {
  const names = doneOn(quilt, day).map(({ name }) => name);
  return `${longDayWords(day)}: ${namesTogether(names) || "nothing ticked"}`;
}

/** Names one after another, such as "Read, Run and Stretch", or empty for none. */
export function namesTogether(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** How long someone has kept a habit up by `today`, and how many times they did it in all. */
export function countOf(view: HouseholdView, habitId: string, today: string): Counted {
  return knownOf(view.ticksOf(habitId), today).counted;
}

type Counted = HabitCount & { times: number };
type Known = { today: string; depths: Map<string, number>; counted: Counted };

const known = new WeakMap<readonly Tick[], Known>();

function knownOf(ticks: readonly Tick[], today: string): Known {
  const last = known.get(ticks);
  if (last?.today === today) return last;
  const days = ticks.map(({ occurrence }) => occurrence);
  const depths = habitDepths(days, today);
  const counted = { ...habitCount(days, today), times: depths.size };
  const made = { today, depths, counted };
  known.set(ticks, made);
  return made;
}
