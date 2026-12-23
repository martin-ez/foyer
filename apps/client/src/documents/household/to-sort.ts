import { comingUp } from "@foyer/shared/documents";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Clock, HouseholdView } from "./view";

/** The ids of what waits in the member's Inbox to be sorted, in the order its page shows it: what
 *  was made on the calendar, then its rows. What says nothing doesn't wait, nor what's ticked. */
export function toSort(view: HouseholdView, clock: Clock): string[] {
  const { inbox } = view;
  if (!inbox) return [];
  const isLeft = (item: Item) =>
    item.title.trim() !== "" && !(item.task && isTicked(view, item, clock));
  const made = comingUp(view, clock, inbox.id).filter(({ item }) => isLeft(item));
  const rows = view.rowsIn(inbox.id).filter((row) => {
    if (row.is === "item") return isLeft(row.item);
    const { kind, text } = row.line;
    return kind === LineKind.PICTURE || text.trim() !== "";
  });
  return [...made.map(({ item }) => item.id), ...rows.map(({ id }) => id)];
}

function isTicked(view: HouseholdView, item: Item, clock: Clock): boolean {
  const now = view.occurrenceOf(item, clock);
  return view.ticksOf(item.id).some(({ occurrence }) => occurrence === now);
}
