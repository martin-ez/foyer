import { create } from "@bufbuild/protobuf";
import { newId } from "@foyer/shared";
import { ItemCreateSchema, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { createItem } from "./items";
import type { RowKey } from "./rows";

/** Adds a task with a checked title at the end of a member's Inbox, as if their device had pushed
 *  it, as a change made at `now`. Returns the rows it changed. */
export function captureTask(
  sql: SqlStorage,
  memberId: string,
  title: string,
  now: number,
): RowKey[] {
  const inbox = sql
    .exec<{ id: string }>("SELECT id FROM spaces WHERE kind = 'inbox' AND owner_id = ?", memberId)
    .one().id;
  const item = { itemId: newId(), kind: ItemKind.TASK, spaceId: inbox, title };
  const made = { at: now, changeId: newId() };
  const applied = createItem(sql, memberId, made, create(ItemCreateSchema, item));
  if ("refused" in applied) throw new Error(`The household refused a capture: ${applied.refused}`);
  return applied.changed;
}
