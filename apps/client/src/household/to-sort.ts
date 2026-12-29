import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Clock, HouseholdView } from "./view";

/** The ids of what waits in the member's Inbox to be sorted, in the order its page shows it. What
 *  says nothing doesn't wait, nor what's ticked. */
export function toSort(view: HouseholdView, clock: Clock): string[] {
  const { inbox } = view;
  if (!inbox) return [];
  const isLeft = (item: Item) => item.title.trim() !== "" && !view.tickNow(item, clock);
  const waiting = view.rowsIn(inbox.id).filter((row) => {
    if (row.is === "item") return isLeft(row.item);
    const { kind, text } = row.line;
    return kind === LineKind.PICTURE || text.trim() !== "";
  });
  return waiting.map(({ id }) => id);
}
