import { useRead, useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import type { DaysFacts } from "./day-facts";
import { heldOnDays, isOverDays } from "./held-on-days";
import type { Long } from "./long-bar";
import { type Lane, lanesIn } from "./month-layout";

/** Where what lasts several days lies among days one after another, with what someone holds or draws
 *  over them where they hold it. */
export function useLongLanes(
  days: readonly string[],
  lasting: DaysFacts["lasting"],
): (Lane & { date: Long })[] {
  const held = useRead(heldOnDays, (now) => {
    if (!now || !isOverDays(now)) return null;
    const { thing, day, last } = now;
    return !thing && day === last ? null : { place: thing?.place ?? null, day, last };
  });
  const newHue = useView((view) => hueOf(view, view.inbox?.id ?? ""));
  const all: Long[] = held
    ? lasting.map((long) =>
        long.place === held.place ? { ...long, first: held.day, last: held.last } : long,
      )
    : lasting;
  const drawn: Long[] =
    held && held.place === null
      ? [{ place: "new", hue: newHue, first: held.day, last: held.last }]
      : [];
  return lanesIn(days, [...all, ...drawn]);
}
