import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { Item, Tick } from "../gen/foyer/documents/v1/item_pb";
import type { DocumentRow } from "./actions";
import type { Clock } from "./days";

/** What decides which tasks are done, as one member sees them. */
export type TickedHousehold = {
  /** The rows of an item's document. */
  rowsIn: (itemId: string) => readonly DocumentRow[];
  /** The tick a task has for now, or null while it's still to do, or for anything else. */
  tickNow: (item: Item, clock: Clock) => Tick | null;
};

/** Whether a task was done by a moment, in milliseconds since 1970, and every item inside it too.
 *  Text and pictures inside it make no difference. */
export function isDoneBy(
  household: TickedHousehold,
  item: Item,
  clock: Clock,
  at: number,
): boolean {
  const tick = household.tickNow(item, clock);
  if (!tick || (tick.doneAt ? timestampMs(tick.doneAt) : 0) > at) return false;
  return household
    .rowsIn(item.id)
    .every((row) => row.is === "line" || isDoneBy(household, row.item, clock, at));
}
