import { moveToKind } from "@foyer/shared";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { messages, named } from "../frame/messages";
import { clock } from "../household/clock";
import type { Household } from "../household/household";
import type { HouseholdView } from "../household/view";
import type { Doing } from "../writing/moves";
import type { MovedRows } from "../writing/paper";
import { budgetOf, rowsOfKind } from "./budget-now";
import { factsOfKind } from "./kinds";

/** Moves rows of the Budget to a kind, after a row there, or for null, after the last item outside a
 *  heading. */
export function movedToKind(
  view: HouseholdView,
  ids: readonly string[],
  kind: BudgetKind,
  after: string | null,
): MovedRows | null {
  const { today } = clock.get();
  const now = budgetOf(view, today);
  if (!now) return null;
  const moved = now.reading.sections.flatMap((section) =>
    section.rows
      .filter(({ id }) => ids.includes(id))
      .map((row) => ({ row, isNewThere: section.kind !== kind })),
  );
  const rows = moved.map(({ row }) => row);
  return {
    ids: rows.map(({ id }) => id),
    changes: moveToKind(rows, rowsOfKind(now, kind), after, today),
    into: moved.some(({ isNewThere }) => isNewThere) ? factsOfKind(kind).name : null,
  };
}

/** Moves a budget item to a kind, after the last item there outside a heading. When that's another
 *  kind, and the page it's moved from doesn't show it any more, it says so and offers to put it back.
 *  Says whether it moved. */
export function moveTo(
  household: Household,
  doing: Doing,
  itemId: string,
  kind: BudgetKind,
  isInSight: boolean,
): boolean {
  const view = household.view.get();
  const moved = movedToKind(view, [itemId], kind, null);
  if (!moved || moved.changes.length === 0) return false;
  const done = doing.make(...moved.changes);
  if (!done) return false;
  if (!moved.into) return true;
  const words = `${named(view.item(itemId)?.title || "No name")} is in ${moved.into}`;
  if (isInSight) messages.speak(words);
  else messages.sayAbout(done, words, () => doing.takeBack(done));
  return true;
}
