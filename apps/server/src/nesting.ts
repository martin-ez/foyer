import type { ItemSetParent } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { budgetRefusals } from "./budget";
import { type Applied, isLater, type Setter } from "./changes";
import {
  eventNeedsCalendar,
  eventsCanMoveTo,
  holdsOccurrence,
  occurrenceMovesWithSeries,
} from "./events";
import { findItem, itemFor, itemsUnder, moveIntoSpace, putAtEnd } from "./items";
import { nextSeq, type RowKey } from "./rows";
import { canSee } from "./spaces";
import { keepOnePlace } from "./stickers";

/** Puts an item the member sees last under another they see, or in its space's list for an empty
 *  parent, keeping one of its stickers on the parent's first page and moving it into the parent's
 *  space with what's under it, unless a later change to its parent, or a later move, won. */
export function setItemParent(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: ItemSetParent,
): Applied {
  const found = itemFor(sql, memberId, change.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  let parentSpace: string | null = null;
  if (change.parentId !== "") {
    const parent = findItem(sql, change.parentId);
    if (!parent || !canSee(sql, memberId, parent.spaceId)) {
      return { refused: "There's no such item to go under." };
    }
    if (item.kind === "budget") return { refused: budgetRefusals.staysAtTop };
    if (parent.kind === "budget") return { refused: budgetRefusals.nothingUnder };
    parentSpace = parent.spaceId;
  }

  const key: RowKey = { kind: "item", id: change.itemId };
  const movesSpace = parentSpace !== null && parentSpace !== item.space_id;
  const lastParent = { at: item.parent_at, changeId: item.parent_change_id };
  const lastSpace = { at: item.space_at, changeId: item.space_change_id };
  if (!isLater(setter, lastParent) || (movesSpace && !isLater(setter, lastSpace))) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  if (
    change.parentId === change.itemId ||
    itemsUnder(sql, change.itemId).includes(change.parentId)
  ) {
    return { refused: "An item can't go under itself, or under an item that's under it." };
  }
  const moving = [change.itemId, ...itemsUnder(sql, change.itemId)];
  if (movesSpace && holdsOccurrence(sql, moving)) return { refused: occurrenceMovesWithSeries };
  if (movesSpace && parentSpace !== null && !eventsCanMoveTo(sql, moving, parentSpace)) {
    return { refused: eventNeedsCalendar };
  }
  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE items SET parent_id = ?, parent_at = ?, parent_change_id = ?, seq = ? WHERE id = ?",
    change.parentId === "" ? null : change.parentId,
    setter.at,
    setter.changeId,
    seq,
    change.itemId,
  );
  const changed =
    movesSpace && parentSpace !== null
      ? moveIntoSpace(sql, change.itemId, item.owner_id, parentSpace, setter, seq)
      : [key];
  if ((item.parent_id ?? "") !== change.parentId) putAtEnd(sql, [change.itemId], setter, seq);
  return { seq, changed: [...changed, ...keepOnePlace(sql, change.itemId, seq)], unchanged: [] };
}
