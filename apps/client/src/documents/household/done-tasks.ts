import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { Item, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Clock, HouseholdView } from "./view";

/** Whether a task was done by a moment, in milliseconds since 1970, and every item inside it too.
 *  Text and pictures inside it make no difference. */
export function isDoneBy(view: HouseholdView, item: Item, clock: Clock, at: number): boolean {
  const tick = view.tickNow(item, clock);
  if (!tick || doneAt(tick) > at) return false;
  return view
    .rowsIn(item.id)
    .every((row) => row.is === "line" || isDoneBy(view, row.item, clock, at));
}

/** When the last of the done tasks inside an item or a space was done, however deep it is, in
 *  milliseconds since 1970, or 0 without any. */
export function lastDoneIn(view: HouseholdView, id: string, clock: Clock): number {
  let last = 0;
  for (const row of view.rowsIn(id)) {
    if (row.is === "line") continue;
    const tick = view.tickNow(row.item, clock);
    last = Math.max(last, tick ? doneAt(tick) : 0, lastDoneIn(view, row.id, clock));
  }
  return last;
}

function doneAt({ doneAt }: Tick): number {
  return doneAt ? timestampMs(doneAt) : 0;
}
