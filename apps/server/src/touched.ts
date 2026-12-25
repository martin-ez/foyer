import { create, equals } from "@bufbuild/protobuf";
import { type ChangeValue, idsChangedBy, isId, type Things, type WhenValue } from "@foyer/shared";
import type { DebtStatement } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { HouseholdSchema } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import type { Item, Occurrence, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type Row, RowSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import type { MemberView } from "./member-view";
import type { RowSent } from "./rows";

type KeptKind =
  | "item"
  | "line"
  | "occurrence"
  | "tick"
  | "household"
  | "spacePosition"
  | "debtStatement"
  | "budgetDraft"
  | "budgetDraftChange";

/** A row that an action can change, as its reversal keeps it. Of the household, only the paint. */
export type Kept = Extract<Row["row"], { case: KeptKind }>;

/** The rows an action touched, by what they're of: an item or a line by its id. */
export type Touched = Map<string, Kept>;

/** The rows an action's changes touch, as they were before it. */
export class TouchedRows {
  readonly #groups = new Set<string>();
  readonly #before: Touched = new Map();

  /** Notes how what changes are about to touch is now, but for what earlier ones touched. */
  note(view: MemberView, changes: readonly ChangeValue[]): void {
    for (const group of new Set(changes.flatMap(groupsOf))) {
      if (this.#groups.has(group)) continue;
      this.#groups.add(group);
      for (const row of rowsAt(view, group)) this.#before.set(keyOf(row), row);
    }
  }

  /** Everything as it was before the first change to it. */
  get before(): Touched {
    return this.#before;
  }

  /** Whether everything is as it was again. */
  isAsBefore(view: MemberView): boolean {
    const now = new Map(
      [...this.#groups].flatMap((group) => rowsAt(view, group)).map((row) => [keyOf(row), row]),
    );
    const keys = new Set([...this.#before.keys(), ...now.keys()]);
    return [...keys].every((key) => isSame(this.#before.get(key), now.get(key)));
  }
}

/** What changes touch, as it is now, with every date that was moved or skipped on its own of the
 *  items whose date or repeat they set. */
export function touched(view: MemberView, changes: readonly ChangeValue[]): Touched {
  const found: Touched = new Map();
  const add = (row: Kept) => found.set(keyOf(row), row);
  for (const group of new Set(changes.flatMap(groupsOf))) rowsAt(view, group).forEach(add);
  for (const { case: kind, value } of changes) {
    if (kind !== "itemSetWhen" && kind !== "itemSetRepeat") continue;
    for (const date of view.changedDatesOf(value.itemId)) add({ case: "occurrence", value: date });
  }
  return found;
}

/** Rows that a reversal keeps, by what they're of. */
export function touchedIn(rows: readonly Row[]): Touched {
  const found: Touched = new Map();
  for (const { row } of rows) if (isKept(row)) found.set(keyOf(row), row);
  return found;
}

/** The items, lines, ticks, occurrences and statements among some rows. */
export function thingsIn(rows: Touched): Things {
  const item = new Map<string, Item>();
  const line = new Map<string, Line>();
  const tick = new Map<string, Tick>();
  const occurrence = new Map<string, Occurrence>();
  const debtStatement = new Map<string, DebtStatement>();
  for (const [key, row] of rows) {
    if (row.case === "item") item.set(key, row.value);
    if (row.case === "line") line.set(key, row.value);
    if (row.case === "tick") tick.set(row.value.id, row.value);
    if (row.case === "occurrence") occurrence.set(key, row.value);
    if (row.case === "debtStatement") debtStatement.set(row.value.id, row.value);
  }
  return { item, line, tick, occurrence, debtStatement };
}

/** The rows of one kind among some. */
export function kept<Kind extends KeptKind>(rows: Touched, kind: Kind): RowSent<Kind>[] {
  return [...rows.values()].flatMap((row) =>
    row.case === kind ? [row.value as RowSent<Kind>] : [],
  );
}

/** Whether a key is of an item or a line, which it's the id of. */
export function isThing(key: string): boolean {
  return isId(key);
}

/** What a change is about, to tell whether two are about the same: the ids of items and lines, and
 *  for anything else, words of its own. */
export function aboutOf(change: ChangeValue): string[] {
  switch (change.case) {
    case "draftChange":
    case "draftUndoChange":
      return [`${change.value.draftId} ${change.value.targetId}`];
    case "draftUndoStatement":
      return [`${change.value.draftId} ${change.value.itemId}`];
    default:
      return groupsOf(change);
  }
}

/** Whether what an action changed is still as it left it, but for the changes that undoing it keeps:
 *  nothing it made holds more, and nothing it changed was deleted or ticked since. */
export function isAsLeft(was: Touched, left: Touched, now: Touched, view: MemberView): boolean {
  for (const key of new Set([...was.keys(), ...left.keys(), ...now.keys()])) {
    if (!isThing(key)) {
      const [ticked, is] = [left.get(key), now.get(key)];
      if ((ticked ?? is)?.case === "tick" && !isSame(ticked, is)) return false;
      continue;
    }
    if (was.has(key)) {
      if (left.has(key) && !now.has(key)) return false;
      continue;
    }
    const [made, is] = [left.get(key), now.get(key)];
    if (made?.case !== is?.case) return false;
    if (made?.case === "line" && is?.case === "line") {
      if (made.value.parentId !== is.value.parentId || made.value.kind !== is.value.kind)
        return false;
    }
    if (made?.case !== "item" || is?.case !== "item") continue;
    const holdsOnlyWhatWasMade = view.idsInside(key).every((id) => left.has(id) && !was.has(id));
    const hasOnly = (rows: Kept[]) => rows.every((row) => left.has(keyOf(row)));
    const hasOnlyItsOwn =
      hasOnly(view.ticksOf(key).map((value) => ({ case: "tick", value }))) &&
      hasOnly(view.changedDatesOf(key).map((value) => ({ case: "occurrence", value }))) &&
      hasOnly(view.statementsOf(key).map((value) => ({ case: "debtStatement", value })));
    if (!holdsOnlyWhatWasMade || !hasOnlyItsOwn) return false;
    if (!hasSameValues(made.value, is.value)) return false;
  }
  return true;
}

/** Whether two rows are the same, or neither is there. */
export function isSame(one: Kept | undefined, other: Kept | undefined): boolean {
  if (!one || !other) return one === other;
  return equals(RowSchema, create(RowSchema, { row: one }), create(RowSchema, { row: other }));
}

const keptKinds: Record<KeptKind, true> = {
  item: true,
  line: true,
  occurrence: true,
  tick: true,
  household: true,
  spacePosition: true,
  debtStatement: true,
  budgetDraft: true,
  budgetDraftChange: true,
};

function isKept(row: Row["row"]): row is Kept {
  return row.case !== undefined && row.case in keptKinds;
}

function keyOf(row: Kept): string {
  switch (row.case) {
    case "item":
    case "line":
      return row.value.id;
    case "occurrence":
    case "tick":
      return groupOf(row.case, row.value.itemId, row.value.occurrence);
    case "household":
      return groupOf(row.case);
    case "spacePosition":
      return groupOf(row.case, row.value.spaceId);
    case "debtStatement":
    case "budgetDraft":
      return groupOf(row.case, row.value.id);
    case "budgetDraftChange":
      return groupOf(row.case, row.value.draftId, row.value.targetId);
  }
}

function groupOf(kind: KeptKind, ...of: string[]): string {
  return [kind, ...of].join(" ");
}

function groupsOf(change: ChangeValue): string[] {
  switch (change.case) {
    case "itemTick":
    case "itemUntick": {
      const { itemId, occurrence } = change.value;
      return [itemId, groupOf("tick", itemId, occurrence)];
    }
    case "occurrenceSet": {
      const { itemId, occurrence } = change.value;
      return [itemId, groupOf("occurrence", itemId, occurrence)];
    }
    case "itemCreate": {
      const { itemId, seriesId, occurrence } = change.value;
      return seriesId === ""
        ? [itemId]
        : [itemId, seriesId, groupOf("occurrence", seriesId, occurrence)];
    }
    case "paintSet":
      return [groupOf("household")];
    case "spaceSetPosition":
      return [groupOf("spacePosition", change.value.spaceId)];
    case "debtSetStatement":
      return [change.value.itemId, groupOf("debtStatement", change.value.statementId)];
    case "debtDeleteStatement":
      return [groupOf("debtStatement", change.value.statementId)];
    case "draftCreate":
    case "draftFromVersion":
    case "draftRename":
    case "draftChange":
    case "draftUndoChange":
    case "draftUndoStatement":
    case "draftDiscard":
    case "draftApply":
      return [groupOf("budgetDraft", change.value.draftId)];
    default:
      return idsChangedBy(change);
  }
}

function rowsAt(view: MemberView, group: string): Kept[] {
  if (isThing(group)) {
    const item = view.item(group);
    if (item) return [{ case: "item", value: item }];
    const line = view.line(group);
    return line ? [{ case: "line", value: line }] : [];
  }
  const [kind, id = "", occurrence] = group.split(" ") as [KeptKind, string?, string?];
  const isIt = (row: Occurrence | Tick) => row.occurrence === occurrence;
  const rowsOf = <Kind extends KeptKind>(of: Kind, rows: readonly RowSent<Kind>[]) =>
    rows.map((value) => ({ case: of, value }) as Extract<Kept, { case: Kind }>);
  switch (kind) {
    case "tick":
      return rowsOf(kind, view.ticksOf(id).filter(isIt));
    case "occurrence":
      return rowsOf(kind, view.changedDatesOf(id).filter(isIt));
    case "household": {
      const paint = view.read(kind)[0]?.paint;
      return [{ case: kind, value: create(HouseholdSchema, paint ? { paint } : {}) }];
    }
    case "spacePosition":
      return rowsOf(kind, view.read(kind, "space_positions.space_id = ?2", id));
    case "debtStatement":
      return rowsOf(kind, view.read(kind, "debt_statements.id = ?2", id));
    case "budgetDraft":
      return [
        ...rowsOf(kind, view.read(kind, "budget_drafts.id = ?2", id)),
        ...rowsOf(
          "budgetDraftChange",
          view.read("budgetDraftChange", "budget_draft_changes.draft_id = ?2", id),
        ),
      ];
    default:
      return [];
  }
}

function hasSameValues(one: Item, other: Item): boolean {
  const valuesOf = ({ parentId, task, icon, repeat, repeatFrom, when, budget }: Item) => [
    ...[parentId, task, icon, repeat, repeatFrom, budget?.kind, budget?.amount],
    ...datesOf(when),
  ];
  const others = valuesOf(other);
  return valuesOf(one).every((value, index) => value === others[index]);
}

function datesOf(when: WhenValue | undefined): string[] {
  return [when?.starts ?? "", when?.ends ?? "", when?.timeZone ?? ""];
}
