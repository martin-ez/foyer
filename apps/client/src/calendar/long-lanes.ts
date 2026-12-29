import { useMemo } from "react";
import { useRead, useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import type { DaysFacts } from "./day-facts";
import { heldOnDays, isOverDays } from "./held-on-days";
import type { Long } from "./long-bar";
import { type Lane, lanesIn } from "./month-layout";

/** What lasts several days, with what someone holds or draws over them where they hold it. */
export function useLongs(lasting: DaysFacts["lasting"]): readonly Long[] {
  const held = useRead(heldOnDays, (now) => {
    if (!now || !isOverDays(now)) return null;
    const { thing, day, last } = now;
    return !thing && day === last ? null : { place: thing?.place ?? null, day, last };
  });
  const newHue = useView((view) => hueOf(view, view.inbox?.id ?? ""));
  return useMemo(() => {
    if (!held) return lasting;
    const [first, last] = [held.day, held.last];
    if (held.place === null) return [...lasting, { place: "new", hue: newHue, first, last }];
    return lasting.map((long) => (long.place === held.place ? { ...long, first, last } : long));
  }, [lasting, held, newHue]);
}

/** Where what lasts several days lies among days one after another, with what someone holds or draws
 *  over them where they hold it. */
export function useLongLanes(
  days: readonly string[],
  lasting: DaysFacts["lasting"],
): (Lane & { date: Long })[] {
  return lanesIn(days, useLongs(lasting));
}
