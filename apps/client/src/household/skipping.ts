import { change, changesOneDate, occurrenceStillOn, skipDate } from "@foyer/shared";
import { messages, named } from "../frame/messages";
import { lastOf, type Trail } from "../frame/trail";
import type { Doing } from "../writing/moves";
import { clock } from "./clock";
import { daysInSentence } from "./date-words";
import type { Household } from "./household";
import { occurrenceAt } from "./item-facts";
import type { HeldDate } from "./moving";
import type { HouseholdView } from "./view";

/** The date that the page a trail ends on was opened from, on Today, a day or the calendar, when
 *  it's one of several that can still be skipped by itself, or null. */
export function dateOpened(view: HouseholdView, trail: Trail): HeldDate | null {
  const { id, way, row = "" } = lastOf(trail);
  const item = way === "listed" ? view.item(id) : undefined;
  if (!item || !changesOneDate(item)) return null;
  const date = occurrenceStillOn(item, view.historyOf(id), occurrenceAt(id, row));
  return date && { id, ...date };
}

/** Skips one date of something that repeats, and says so with an Undo and a way to delete it with all
 *  its dates. Calls `undone` once someone undoes either. Gives false when it changed nothing. */
export function skipOne(
  household: Household,
  doing: Doing,
  { id, occurrence, when }: HeldDate,
  { undone }: { undone?: (() => void) | undefined } = {},
): boolean {
  const view = household.view.get();
  const item = view.item(id);
  if (!item) return false;
  const now = clock.get();
  const done = doing.make(...skipDate(id, occurrence, view.historyOf(id), now.today));
  if (!done) return false;
  const name = named(item.title || "No name");
  const undo = () => {
    doing.takeBack(done);
    undone?.();
  };
  const deleteThemAll = () => {
    const isThere = household.view.get().item(id) !== undefined;
    const all = isThere ? doing.make(change({ case: "delete", value: { id } })) : null;
    if (!all) return;
    messages.sayAbout(all, `${name} is deleted`, () => {
      doing.takeBack(all);
      undo();
    });
  };
  messages.sayAbout(
    done,
    `${name} is off ${daysInSentence(when, now)}, just this once`,
    { title: "Delete them all", go: deleteThemAll },
    undo,
  );
  return true;
}
