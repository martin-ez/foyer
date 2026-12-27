import { isId, orderBetween, textProblem } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, first, insert, refuse, refuseFor } from "./act";
import {
  isHabits,
  positionIn,
  refuseUsedId,
  type StoredItem,
  type StoredLine,
  sees,
  storedItem,
  storedLine,
} from "./things";

/** Where words that come too late go: under the line they were for or where it was, or inside the
 *  item they were the title of. */
export type KeptWhere = { under: StoredItem | StoredLine } | { inside: StoredItem } | null;

/** The line that keeps the late words an id is for, once there's one. Refused when it has gone
 *  since, or when it isn't an id a line can have. */
export function lineKeeping(act: Act, keptAsId: string): StoredLine | null {
  if (keptAsId === "") return null;
  if (!isId(keptAsId)) refuse("The id of a line that keeps words must be a UUID version 7.");
  const kept = storedLine(act.sql, keptAsId);
  if (kept && !isOpen(act, kept)) refuse("The line that kept these words is gone.");
  return kept;
}

/** Keeps words that came too late to replace what's there, as a line of their own: where they were
 *  meant to go, or at the end of the member's Inbox when that place is gone, archived or out of
 *  their sight. Refused when the change doesn't say which line keeps them. */
export function keepLateWords(act: Act, words: string, keptAsId: string, where: KeptWhere): void {
  if (keptAsId === "") refuse("What it says has changed since, or someone is writing there.");
  refuseFor(textProblem(words));
  if (words === "") return;
  refuseUsedId(act, keptAsId);
  insert(act.sql, "lines", {
    id: keptAsId,
    ...placeIn(act, where),
    text: words,
    created_by: act.memberId,
    created_at: act.at,
    seq: act.seq,
  });
}

/** Whether a member can change something as it is: they see it, and neither it nor its space is put
 *  away. */
export function isOpen(act: Act, thing: StoredItem | StoredLine): boolean {
  return sees(act.memberId, thing) && thing.deleted_at === null && thing.archived === 0;
}

type Place = {
  parent_id: string;
  space_id: string;
  position: string;
  kind: LineKind;
  budget_kind: BudgetKind;
};

function placeIn(act: Act, where: KeptWhere): Place {
  const place = where && ("inside" in where ? startOf(act, where.inside) : under(act, where.under));
  if (place) return place;
  const inbox = inboxOf(act);
  return { ...textIn(inbox), position: positionIn(act.sql, inbox.id, "") };
}

function startOf(act: Act, item: StoredItem): Place | null {
  if (!isOpen(act, item)) return null;
  return { ...textIn(item), position: positionAfter(act.sql, item.id, null) };
}

function under(act: Act, thing: StoredItem | StoredLine): Place | null {
  const document = storedItem(act.sql, thing.parent_id ?? "");
  if (!document || !isOpen(act, document)) return null;
  const position =
    thing.position === ""
      ? positionIn(act.sql, document.id, "")
      : positionAfter(act.sql, document.id, thing.position);
  const place = { ...textIn(document), position };
  if ("budget_kind" in thing && thing.kind !== LineKind.PICTURE) {
    return { ...place, kind: thing.kind, budget_kind: thing.budget_kind };
  }
  const isPlan = document.parent_id === null && document.space_kind === SpaceKind.BUDGET;
  return isPlan || isHabits(document) ? null : place;
}

function textIn(item: StoredItem) {
  const { id, space_id } = item;
  return {
    parent_id: id,
    space_id,
    kind: LineKind.TEXT,
    budget_kind: BudgetKind.UNSPECIFIED,
  };
}

function positionAfter(sql: SqlStorage, parentId: string, after: string | null): string {
  const next = first<{ position: string }>(
    sql,
    `SELECT position FROM (
       SELECT position FROM items WHERE parent_id = ?1 AND deleted_at IS NULL
       UNION ALL SELECT position FROM lines WHERE parent_id = ?1 AND deleted_at IS NULL
     ) WHERE position > ?2 ORDER BY position LIMIT 1`,
    parentId,
    after ?? "",
  );
  return orderBetween(after, next?.position ?? null);
}

function inboxOf(act: Act): StoredItem {
  const { item_id } = act.sql
    .exec<{ item_id: string }>(
      "SELECT item_id FROM spaces WHERE kind = ? AND owner_id = ?",
      SpaceKind.INBOX,
      act.memberId,
    )
    .one();
  return storedItem(act.sql, item_id) ?? refuse("There's no Inbox to keep these words in.");
}
