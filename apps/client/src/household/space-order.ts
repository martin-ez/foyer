import { orderSpace as orderedSpace } from "@foyer/shared";
import type { Household } from "./household";

/** Puts a space after another one in this person's own order, or first for null. The others see
 *  theirs as they left it. Says whether it's there. */
export function orderSpace(household: Household, id: string, after: string | null): boolean {
  const { rows, everySpace } = household.view.get();
  if (!everySpace.some((space) => space.id === id)) return false;
  const changes = orderedSpace(everySpace, rows.spacePosition.values(), id, after);
  return changes.length === 0 || household.make(...changes);
}
