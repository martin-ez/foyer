import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared/documents";
import { ChangeSchema } from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { first } from "./act";
import { applyChanges } from "./changes";

/** Adds a task with a checked title at the end of a member's Inbox, as if their device had pushed
 *  it, as a change made at `now`. */
export function captureTask(
  storage: DurableObjectStorage,
  memberId: string,
  title: string,
  now: number,
): void {
  const inbox = first<{ item_id: string }>(
    storage.sql,
    "SELECT item_id FROM spaces WHERE owner_id = ? AND kind = ?",
    memberId,
    SpaceKind.INBOX,
  );
  const value = { itemId: newId(), parentId: inbox?.item_id ?? "", title, task: true };
  const made = { changeId: newId(), at: timestampFromMs(now) };
  const change = create(ChangeSchema, { ...made, change: { case: "itemCreate", value } });
  const [result] = applyChanges(storage, memberId, [change], now);
  if (result?.result.case !== "seq") throw new Error("The household refused a capture.");
}
