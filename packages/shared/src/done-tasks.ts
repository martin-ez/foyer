import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { DocumentRow } from "./actions";
import type { Clock } from "./days";
import type { Item, Tick } from "./gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "./gen/foyer/documents/v1/space_pb";

/** What decides which tasks are done, as one member sees them. */
export type TickedHousehold = {
  /** The rows of an item's document. */
  rowsIn: (itemId: string) => readonly DocumentRow[];
  /** The tick a task has for now, or null while it's still to do, or for anything else. */
  tickNow: (item: Item, clock: Clock) => Tick | null;
};

/** Whether an item is a space whose page leaves out its done tasks. An Inbox's always does. */
export function hidesDone({ space }: Item): boolean {
  if (space?.kind === SpaceKind.INBOX) return true;
  return space?.kind === SpaceKind.ORDINARY && !space.showDone;
}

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
