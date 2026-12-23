import { moveBack, moveToKind } from "@foyer/shared/documents";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { messages, named } from "../frame/messages";
import { clock } from "../household/clock";
import type { Household } from "../household/household";
import { budgetOf, rowsOfKind } from "./budget-now";
import { factsOfKind } from "./kinds";

/** Moves a budget item to a kind, after a row there, or for null, after the last item outside a
 *  heading. When that's another kind, it says so and offers to put it back. Says whether it moved. */
export function moveTo(
  household: Household,
  itemId: string,
  kind: BudgetKind,
  after: string | null = null,
): boolean {
  const { today } = clock.get();
  const view = household.view.get();
  const now = budgetOf(view, today);
  const item = view.item(itemId);
  if (!now || !item?.budget) return false;
  const undo = household.undoing([itemId], () => moveBack(item, kind));
  if (!household.make(...moveToKind(item, rowsOfKind(now, kind), after, today))) return false;
  if (item.budget.kind !== kind) {
    messages.say(`${named(item.title || "No name")} is in ${factsOfKind(kind).name}`, undo);
  }
  return true;
}
