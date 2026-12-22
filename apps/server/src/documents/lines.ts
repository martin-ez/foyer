import { isId, itemsLinkedIn, textProblem, titleProblem } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type LineCreate,
  LineKind,
  type LineSetKind,
  type LineSetText,
  type LineTurnIntoItem,
  type Picture,
} from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, insert, refuse, refuseFor, wins } from "./act";
import {
  itemFor,
  lineFor,
  parentFor,
  positionIn,
  refusals,
  refuseUsedId,
  type StoredItem,
  type StoredLine,
  sees,
  setAtOf,
  storedLine,
  turnLineIntoItem,
  write,
} from "./things";

/** Adds a line to a document. */
export function createLine(act: Act, change: LineCreate): void {
  refuseUsedId(act, change.lineId);
  const parent = parentFor(act, change.parentId);
  const { kind, text, picture, budgetKind } = change;
  refuseUnknown(kind);
  refuseFor(textProblem(text));
  if ((kind === LineKind.PICTURE) !== (picture !== undefined)) {
    refuse("A picture's line has its picture, and no other line has one.");
  }
  if (picture) refuseFor(pictureProblem(picture));
  const atTopOfBudget = isBudget(parent);
  if (atTopOfBudget !== (budgetKind in BudgetKind && budgetKind !== BudgetKind.UNSPECIFIED)) {
    refuse("Only a line at the top of the Budget is in the section of a kind.");
  }
  if (atTopOfBudget) refuseNotHeading(kind);
  insert(act.sql, "lines", {
    id: change.lineId,
    parent_id: parent.id,
    space_id: parent.space_id,
    position: positionIn(act.sql, parent.id, change.position),
    kind,
    text,
    picture_id: picture?.pictureId ?? null,
    width: picture?.width ?? null,
    height: picture?.height ?? null,
    budget_kind: budgetKind,
    created_by: act.memberId,
    created_at: act.at,
    seq: act.seq,
  });
  keepLinkedItems(act, text);
}

/** Changes what a line says. */
export function setText(act: Act, change: LineSetText): void {
  refuseFor(textProblem(change.text));
  const line = lineFor(act, change.lineId);
  if (!line) return;
  if (setValue(act, line, "text", { text: change.text })) keepLinkedItems(act, change.text);
}

/** Changes what a line is, except to or from a picture. */
export function setKind(act: Act, change: LineSetKind): void {
  const { kind } = change;
  refuseUnknown(kind);
  const line = lineFor(act, change.lineId);
  if (!line) return;
  if (kind === LineKind.PICTURE || line.kind === LineKind.PICTURE) {
    refuse("A picture can't turn into another kind of line, or another kind into a picture.");
  }
  if (line.budget_kind !== BudgetKind.UNSPECIFIED) refuseNotHeading(kind);
  setValue(act, line, "kind", { kind });
}

/** Turns a line into an item with the same id, in the same place. */
export function turnIntoItem(act: Act, change: LineTurnIntoItem): void {
  const title = change.title.trim();
  refuseFor(titleProblem(title));
  const line = lineFor(act, change.lineId);
  if (line) turnLineIntoItem(act, line, title, change.task);
}

/** Turns lines of text that a text links to, which were items, into items again, so that the links
 *  lead somewhere. */
export function keepLinkedItems(act: Act, text: string): void {
  for (const id of itemsLinkedIn(text)) {
    const line = storedLine(act.sql, id);
    if (!line || line.deleted_at !== null || line.archived !== 0) continue;
    if (line.kind === LineKind.PICTURE || line.space_kind === SpaceKind.BUDGET) continue;
    if (sees(act.memberId, line)) itemFor(act, id);
  }
}

function setValue(
  act: Act,
  line: StoredLine,
  value: string,
  columns: Record<string, SqlStorageValue>,
): boolean {
  const setAt = setAtOf(line);
  if (!wins(act, setAt, value)) return false;
  write(act, "lines", line.id, setAt, columns);
  return true;
}

function isBudget(item: StoredItem): boolean {
  return item.parent_id === null && item.space_kind === SpaceKind.BUDGET;
}

function refuseUnknown(kind: LineKind): void {
  if (!(kind in LineKind) || kind === LineKind.UNSPECIFIED) refuse("There's no such kind of line.");
}

function refuseNotHeading(kind: LineKind): void {
  if (kind !== LineKind.HEADING && kind !== LineKind.SMALL_HEADING) refuse(refusals.inBudget);
}

function pictureProblem({ pictureId, width, height }: Picture): string | null {
  if (!isId(pictureId)) return "A picture's id must be a UUID version 7.";
  return width > 0 && height > 0 ? null : "A picture has a width and a height.";
}
