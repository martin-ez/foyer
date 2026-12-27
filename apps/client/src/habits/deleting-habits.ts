import { type ChangeValue, change, deleteHabit, isGoingOn } from "@foyer/shared";
import type { HouseholdView } from "../household/view";

/** What deletes an item, or a line. A habit someone did keeps those days. */
export function deletesOf(view: HouseholdView, id: string): ChangeValue[] {
  const item = view.item(id);
  if (!item?.habit) return [change({ case: "delete", value: { id } })];
  const inside = view.rowsIn(id).map((row) => row.id);
  return deleteHabit(item, { isTicked: wasEverDone(view, id), inside });
}

/** What deleting something also says of the days it was done: that they stay in the quilt, or for a
 *  habit deleted before, that they went too. Empty for anything else. */
export function saysOfDays(view: HouseholdView, id: string): string {
  const item = view.item(id);
  if (!item?.habit || !wasEverDone(view, id)) return "";
  return isGoingOn(item) ? ". Its days stay in the quilt" : ". Its days are too";
}

function wasEverDone(view: HouseholdView, id: string): boolean {
  return view.ticksOf(id).length > 0;
}
