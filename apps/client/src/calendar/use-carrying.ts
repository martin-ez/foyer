import { isIsoDate } from "@foyer/shared";
import { type RefObject, use, useLayoutEffect, useMemo, useRef } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "../design/moved-view";
import { type PageParts, PagePartsContext } from "../frame/parts";
import { clock } from "../household/clock";
import type { Household } from "../household/household";
import { useHousehold } from "../household/household-context";
import { moveOnCalendar } from "../household/moving";
import type { Editor } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { Carrying } from "./carrying";
import type { OnDay } from "./day-facts";
import { type HeldOnDays, whenHeldOn } from "./held-on-days";
import type { Holdable } from "./holdable";
import { isNamedOver } from "./named-on-days";

/** Lets someone hold what's on the days in `window`, and draw something new there, for `paper`. While
 *  they type, a press there only stops that. `lifted` is called once they hold something, and `turn`
 *  brings the days after, or those before for -1, to what's held at the screen's edges. */
export function useCarrying(
  paper: Paper,
  window: RefObject<HostInstance | null>,
  { lifted, turn }: { lifted?: () => void; turn?: (by: number) => void } = {},
): Carrying {
  const household = useHousehold();
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const latest = useRef({ paper, lifted, turn });
  latest.current = { paper, lifted, turn };
  const carrying = useMemo(
    () =>
      new Carrying({
        window: () => window.current && elementOf(window.current),
        lifted: () => {
          editor.stop();
          latest.current.lifted?.();
        },
        turn: (by) => latest.current.turn?.(by),
        dropped: (held) => letGo(household, editor, latest.current.paper, held),
      }),
    [household, editor, window],
  );
  useLayoutEffect(() => {
    if (!window.current) return;
    return carrying.guard(elementOf(window.current), ({ target }) =>
      onlyStops(editor, parts, latest.current.paper, target as Node),
    );
  }, [carrying, editor, parts, window]);
  return carrying;
}

/** What someone can hold of something a day shows, or null when it can't move, as a bill that's
 *  paid. */
export function holdableOf(
  household: Household,
  { id, place, occurrence, when, name, hue, tickedBy }: OnDay,
  { on = null, minutes }: Pick<Holdable, "minutes"> & Partial<Pick<Holdable, "on">>,
): Holdable | null {
  const isTimeless = household.view.get().item(id)?.budget !== undefined;
  if (!when || (isTimeless && tickedBy !== null)) return null;
  return { id, place, occurrence, when, name, hue, minutes, on, isTimeless };
}

function letGo(household: Household, editor: Editor, paper: Paper, held: HeldOnDays) {
  const { thing, does, day, last, at, minutes } = held;
  if (thing) {
    const when = whenHeldOn(held, clock.get().timeZone);
    const item = household.view.get().item(thing.id);
    if (!item || !when) return;
    const isNamed = isNamedOver(held, item, when);
    moveOnCalendar(household, editor, thing, when, {
      isInSight: () => isNamed,
      ends: does === "ends",
    });
  } else if (at !== null) editor.startAt(paper, at, minutes, day);
  else if (last !== day) editor.startOver(paper, day, last);
}

function onlyStops(editor: Editor, parts: PageParts, paper: Paper, target: Node): boolean {
  const on = editor.on.get();
  if (!on) return false;
  const pressed = [...parts.rows.values()].find(
    ({ id, row }) => !isIsoDate(id) && row?.contains(target),
  );
  if (pressed && (pressed.id === on.id || on.paper !== paper)) return false;
  editor.stop();
  return true;
}
