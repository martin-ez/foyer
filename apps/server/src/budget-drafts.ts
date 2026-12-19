import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  type BudgetKindName,
  budgetDraftNameProblem,
  budgetKindNamed,
  budgetRule,
  canBePaidByHand,
  changesBackTo,
  debtBalanceProblem,
  debtRateProblem,
  dueDateFrom,
  formatRepeat,
  hasDueDate,
  isId,
  isIsoDate,
  itemPositionProblem,
  itemTitleProblem,
  latestStatements,
  listLinePositionProblem,
  listLineProblem,
  newId,
  parseRepeat,
} from "@foyer/shared";
import {
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftTarget,
  type BudgetPlan,
  BudgetPlanSchema,
  type DraftApply,
  type DraftChange,
  type DraftCreate,
  type DraftDiscard,
  type DraftFromVersion,
  type DraftRename,
  type DraftUndoChange,
  type DraftUndoStatement,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { DebtSetStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import {
  BudgetKind,
  ItemCreateSchema,
  ItemDeleteSchema,
  ItemKind,
  ItemSetAmountSchema,
  ItemSetBudgetKindSchema,
  ItemSetPaidByHandSchema,
  ItemSetPositionSchema,
  ItemSetRepeatSchema,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  ListLineCreateSchema,
  ListLineDeleteSchema,
  ListLineEditSchema,
  ListLineMoveSchema,
} from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { budgetFieldsIn, setItemAmount, setItemBudgetKind, setItemPaidByHand } from "./budget";
import { type Applied, isLater, type Setter } from "./changes";
import { debtRefusals, setDebtStatement } from "./debts";
import {
  type StoredItemFields,
  type StoredLineFields,
  storedItemFields,
  storedLineFields,
} from "./draft-fields";
import {
  createItem,
  deleteItem,
  idWasUsed,
  setItemField,
  setItemPosition,
  setItemRepeat,
} from "./items";
import { createListLine, deleteListLine, editListLine, moveListLine } from "./lists";
import { bury, nextSeq, type RowKey, readRows } from "./rows";

/** Why changes to the Budget space's drafts are refused. */
export const draftRefusals = {
  noSuchDraft: "There's no such draft.",
  alreadyThePlan: "This draft is already the plan, and changes no more.",
  noSuchVersion: "There's no such earlier plan.",
  noSuchItem: "There's no such item in the Budget space.",
  noSuchLine: "There's no such line in the Budget space.",
  takenOut: "This draft takes it out. Take that back to change it.",
  keepsPlace: "In the Budget space, a line stays in its kind's section or its document.",
  underRemoved: "A line can't go under an item the draft takes out.",
} as const;

type DraftRow = {
  id: string;
  name: string;
  name_at: number;
  name_change_id: string;
  closed_at: number | null;
};

type ChangeRow = {
  id: string;
  target: Target;
  target_id: string;
  change: Kind;
  fields: string;
  fields_set: string;
};

type Target = "item" | "line";

type Kind = "add" | "edit" | "remove";

type Fields = StoredItemFields | StoredLineFields;

type FieldsSet = Record<string, [at: number, changeId: string]>;

/** Opens a new draft over the plan, with no changes, made by the member. */
export function createDraft(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: DraftCreate,
): Applied {
  const name = change.name.trim();
  const problem = newDraftProblem(sql, change.draftId, name);
  if (problem) return { refused: problem };
  const seq = nextSeq(sql);
  insertDraft(sql, { id: change.draftId, name, madeBy: memberId, setter, seq });
  return { seq, changed: [draftKey(change.draftId)], unchanged: [] };
}

/** Renames an open draft, unless a later rename won. Renaming a draft thrown away has no effect. */
export function renameDraft(sql: SqlStorage, setter: Setter, change: DraftRename): Applied {
  const name = change.name.trim();
  const problem = budgetDraftNameProblem(name);
  if (problem) return { refused: problem };
  const found = openDraftFor(sql, change.draftId);
  if (!("draft" in found)) return found.applied;
  const key = draftKey(change.draftId);
  const { name_at: at, name_change_id: changeId } = found.draft;
  if (!isLater(setter, { at, changeId })) return noEffect(sql, [key]);
  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE budget_drafts SET name = ?, name_at = ?, name_change_id = ?, seq = ? WHERE id = ?",
    name,
    setter.at,
    setter.changeId,
    seq,
    change.draftId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Adds, changes or removes an item or a line in an open draft, merging each field into what the
 *  draft does to it unless a later change to it won; removing what it adds takes the add back.
 *  Changing a draft thrown away, or an item or line deleted from the plan, has no effect. */
export function changeDraft(sql: SqlStorage, setter: Setter, change: DraftChange): Applied {
  const target = targetNames[change.target];
  const kind = kindNames[change.change];
  if (!target) return { refused: "A draft changes an item or a line." };
  if (!kind) return { refused: "A draft adds, changes or removes an item or a line." };
  const incoming = incomingFields(change, target, kind);
  if ("problem" in incoming) return { refused: incoming.problem };
  const found = openDraftFor(sql, change.draftId);
  if (!("draft" in found)) return found.applied;
  const existing = changeRowFor(sql, change.draftId, change.targetId);
  if (kind === "remove") return removeInDraft(sql, setter, change, target, existing);
  if (existing && existing.target !== target) return { refused: "This is another kind of thing." };
  if (existing?.change === "remove") return { refused: draftRefusals.takenOut };
  if (kind === "add" && existing?.change !== "add") {
    if (!isId(change.targetId))
      return { refused: "A new item's or line's id must be a UUID version 7." };
    if (existing || idWasUsed(sql, change.targetId)) {
      return { refused: "A line or an item with this id already exists." };
    }
  }
  const rowKind = existing?.change ?? kind;
  let planned: PlanItem | null = null;
  if (rowKind !== "add") {
    const plan =
      target === "item" ? planItem(sql, change.targetId) : planLine(sql, change.targetId);
    if (plan === "none") {
      return { refused: target === "item" ? draftRefusals.noSuchItem : draftRefusals.noSuchLine };
    }
    if (plan === "deleted") return noEffect(sql, existing ? [changeKey(existing.id)] : []);
    if (target === "item") planned = plan as PlanItem;
  }
  const before = existing ? (JSON.parse(existing.fields) as Fields) : {};
  const fields = target === "item" ? withImpliedByKind(planned, before, incoming) : incoming;
  const merged = mergeFields(existing, fields, setter);
  const problem =
    target === "item"
      ? itemProblem(planned, merged.fields as StoredItemFields)
      : lineProblem(sql, change.draftId, rowKind, existing, merged.fields as StoredLineFields);
  if (problem) return { refused: problem };
  if (existing && !merged.changed) return noEffect(sql, [changeKey(existing.id)]);

  const seq = nextSeq(sql);
  const id = existing?.id ?? newId();
  if (existing) {
    sql.exec(
      "UPDATE budget_draft_changes SET fields = ?, fields_set = ?, seq = ? WHERE id = ?",
      JSON.stringify(merged.fields),
      JSON.stringify(merged.set),
      seq,
      id,
    );
  } else {
    insertChange(sql, {
      id,
      draftId: change.draftId,
      target,
      targetId: change.targetId,
      kind,
      fields: merged.fields,
      set: merged.set,
      seq,
    });
  }
  return { seq, changed: [changeKey(id)], unchanged: [] };
}

/** Takes back what an open draft does to an item or a line, and with an added item, the lines the
 *  draft adds under it. Taking back what it doesn't change, or in a draft thrown away, has no
 *  effect. */
export function undoDraftChange(sql: SqlStorage, change: DraftUndoChange): Applied {
  const found = openDraftFor(sql, change.draftId);
  if (!("draft" in found)) return found.applied;
  const existing = changeRowFor(sql, change.draftId, change.targetId);
  if (!existing) return noEffect(sql, []);
  const seq = nextSeq(sql);
  return { seq, changed: takeBack(sql, change.draftId, existing, seq), unchanged: [] };
}

/** Takes back the statement an open draft sets for a Debt, keeping the rest of what it does to the
 *  item, and the whole change when that leaves an edit setting nothing. Taking back a statement it
 *  doesn't set, or in a draft thrown away, has no effect. */
export function undoDraftStatement(sql: SqlStorage, change: DraftUndoStatement): Applied {
  const found = openDraftFor(sql, change.draftId);
  if (!("draft" in found)) return found.applied;
  const existing = changeRowFor(sql, change.draftId, change.itemId);
  if (existing?.target !== "item") return noEffect(sql, []);
  const { statement, ...fields } = JSON.parse(existing.fields) as StoredItemFields;
  if (!statement) return noEffect(sql, [changeKey(existing.id)]);
  const seq = nextSeq(sql);
  if (existing.change === "edit" && Object.keys(fields).length === 0) {
    return { seq, changed: takeBack(sql, change.draftId, existing, seq), unchanged: [] };
  }
  const { statement: _, ...set } = JSON.parse(existing.fields_set) as FieldsSet;
  sql.exec(
    "UPDATE budget_draft_changes SET fields = ?, fields_set = ?, seq = ? WHERE id = ?",
    JSON.stringify(fields),
    JSON.stringify(set),
    seq,
    existing.id,
  );
  return { seq, changed: [changeKey(existing.id)], unchanged: [] };
}

/** Throws an open draft away, deleting it and its changes, leaving tombstones for every member.
 *  Throwing it away again has no effect. */
export function discardDraft(sql: SqlStorage, change: DraftDiscard): Applied {
  const found = draftFor(sql, change.draftId);
  if (!("draft" in found)) return found.applied;
  if (found.draft.closed_at !== null) return { refused: draftRefusals.alreadyThePlan };
  const seq = nextSeq(sql);
  const changes = sql
    .exec<{ id: string }>(
      "DELETE FROM budget_draft_changes WHERE draft_id = ? RETURNING id",
      change.draftId,
    )
    .toArray()
    .map(({ id }) => changeKey(id));
  sql.exec("DELETE FROM budget_drafts WHERE id = ?", change.draftId);
  const deleted = [...changes, draftKey(change.draftId)];
  bury(
    sql,
    deleted.map((key) => ({ ...key, visibleTo: null, seq })),
  );
  return { seq, changed: deleted, unchanged: [] };
}

/** Makes an open draft the plan and closes it, keeping the plan before as an earlier plan. Its
 *  changes apply by the member at `now`, all or none, but those to what was deleted since, a bill
 *  it makes paid by hand due from `on`. A closed draft, or one thrown away, is left as it is. */
export function applyDraft(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: DraftApply,
  now: number,
): Applied {
  if (change.on !== "" && !isIsoDate(change.on)) return { refused: todayRefusal };
  const found = draftFor(sql, change.draftId);
  if (!("draft" in found)) return found.applied;
  const key = draftKey(change.draftId);
  if (found.draft.closed_at !== null) return noEffect(sql, [key]);
  const budget = budgetSpaceId(sql);
  if (budget === null) return { refused: "The household has no Budget space." };
  const before = planNow(sql, budget);

  const rows = changeRowsOf(sql, change.draftId);
  const of = (target: Target, kind: Kind) =>
    rows.filter((row) => row.target === target && row.change === kind);
  const by = { sql, memberId, setter, budget, now, today: change.on };
  const steps = [
    ...of("item", "add").map((row) => () => addItem(by, row)),
    ...of("item", "edit").map((row) => () => editItem(by, row)),
    ...of("line", "add").map((row) => () => addLine(by, row)),
    ...of("line", "edit").map((row) => () => editLine(by, row)),
    ...of("line", "remove").map((row) => () => [
      deleteListLine(sql, memberId, create(ListLineDeleteSchema, { lineId: row.target_id })),
    ]),
    ...of("item", "remove").map((row) => () => [
      deleteItem(sql, memberId, setter, create(ItemDeleteSchema, { itemId: row.target_id }), now),
    ]),
  ];
  const changed: RowKey[] = [];
  const unchanged: RowKey[] = [];
  for (const step of steps) {
    for (const applied of step()) {
      if ("refused" in applied) return applied;
      changed.push(...applied.changed);
      unchanged.push(...applied.unchanged);
    }
  }

  const seq = nextSeq(sql);
  sql.exec(
    "UPDATE budget_drafts SET closed_at = ?, seq = ? WHERE id = ?",
    setter.at,
    seq,
    change.draftId,
  );
  const versionId = newId();
  sql.exec(
    `INSERT INTO budget_versions (id, draft_id, draft_name, made_by, made_at, plan, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    versionId,
    change.draftId,
    found.draft.name,
    memberId,
    setter.at,
    toBinary(BudgetPlanSchema, before).slice().buffer,
    seq,
  );
  return { seq, changed: [...changed, key, versionKey(versionId)], unchanged };
}

/** Opens a new draft, made by the member, of the changes that put an earlier plan back over the
 *  plan as it is now, as `changesBackTo` works them out for the device's today. */
export function draftFromVersion(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  change: DraftFromVersion,
): Applied {
  const name = change.name.trim();
  const problem =
    newDraftProblem(sql, change.draftId, name) ?? (isIsoDate(change.on) ? null : todayRefusal);
  if (problem) return { refused: problem };
  const [version] = sql
    .exec<{ plan: ArrayBuffer }>("SELECT plan FROM budget_versions WHERE id = ?", change.versionId)
    .toArray();
  if (!version) return { refused: draftRefusals.noSuchVersion };
  const budget = budgetSpaceId(sql);
  if (budget === null) return { refused: "The household has no Budget space." };
  const earlier = fromBinary(BudgetPlanSchema, new Uint8Array(version.plan));
  const changes = changesBackTo(planNow(sql, budget), earlier, change.on, newId);

  const seq = nextSeq(sql);
  insertDraft(sql, { id: change.draftId, name, madeBy: memberId, setter, seq });
  const changed: RowKey[] = [draftKey(change.draftId)];
  for (const each of changes) {
    const id = newId();
    const fields = fieldsOf(each);
    const set: FieldsSet = Object.fromEntries(
      Object.keys(fields).map((field) => [field, [setter.at, setter.changeId]]),
    );
    insertChange(sql, {
      id,
      draftId: change.draftId,
      target: each.target === BudgetDraftTarget.ITEM ? "item" : "line",
      targetId: each.targetId,
      kind: kindNames[each.change] ?? "edit",
      fields,
      set,
      seq,
    });
    changed.push(changeKey(id));
  }
  return { seq, changed, unchanged: [] };
}

const todayRefusal = "Today must be a day, as in “2026-12-18”.";

const targetNames: Partial<Record<BudgetDraftTarget, Target>> = {
  [BudgetDraftTarget.ITEM]: "item",
  [BudgetDraftTarget.LINE]: "line",
};

const kindNames: Partial<Record<BudgetDraftChangeKind, Kind>> = {
  [BudgetDraftChangeKind.ADD]: "add",
  [BudgetDraftChangeKind.EDIT]: "edit",
  [BudgetDraftChangeKind.REMOVE]: "remove",
};

function draftKey(id: string): RowKey {
  return { kind: "budget_draft", id };
}

function changeKey(id: string): RowKey {
  return { kind: "budget_draft_change", id };
}

function versionKey(id: string): RowKey {
  return { kind: "budget_version", id };
}

function noEffect(sql: SqlStorage, unchanged: RowKey[]): Applied {
  return { seq: nextSeq(sql), changed: [], unchanged };
}

function buried(sql: SqlStorage, kind: RowKey["kind"], id: string): boolean {
  return (
    sql.exec("SELECT 1 FROM tombstones WHERE kind = ? AND id = ?", kind, id).toArray().length > 0
  );
}

function draftFor(sql: SqlStorage, draftId: string): { draft: DraftRow } | { applied: Applied } {
  const [draft] = sql
    .exec<DraftRow>(
      "SELECT id, name, name_at, name_change_id, closed_at FROM budget_drafts WHERE id = ?",
      draftId,
    )
    .toArray();
  if (draft) return { draft };
  if (buried(sql, "budget_draft", draftId)) return { applied: noEffect(sql, [draftKey(draftId)]) };
  return { applied: { refused: draftRefusals.noSuchDraft } };
}

function openDraftFor(
  sql: SqlStorage,
  draftId: string,
): { draft: DraftRow } | { applied: Applied } {
  const found = draftFor(sql, draftId);
  if ("draft" in found && found.draft.closed_at !== null) {
    return { applied: { refused: draftRefusals.alreadyThePlan } };
  }
  return found;
}

function newDraftProblem(sql: SqlStorage, draftId: string, name: string): string | null {
  if (!isId(draftId)) return "A draft's id must be a UUID version 7.";
  const used =
    sql.exec("SELECT 1 FROM budget_drafts WHERE id = ?", draftId).toArray().length > 0 ||
    buried(sql, "budget_draft", draftId);
  if (used) return "A draft with this id already exists.";
  return budgetDraftNameProblem(name);
}

function insertDraft(
  sql: SqlStorage,
  draft: { id: string; name: string; madeBy: string; setter: Setter; seq: number },
): void {
  sql.exec(
    `INSERT INTO budget_drafts (id, name, name_at, name_change_id, made_by, made_at, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    draft.id,
    draft.name,
    draft.setter.at,
    draft.setter.changeId,
    draft.madeBy,
    draft.setter.at,
    draft.seq,
  );
}

function insertChange(
  sql: SqlStorage,
  change: {
    id: string;
    draftId: string;
    target: Target;
    targetId: string;
    kind: Kind;
    fields: Fields;
    set: FieldsSet;
    seq: number;
  },
): void {
  sql.exec(
    `INSERT INTO budget_draft_changes (id, draft_id, target, target_id, change, fields, fields_set,
       seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    change.id,
    change.draftId,
    change.target,
    change.targetId,
    change.kind,
    JSON.stringify(change.fields),
    JSON.stringify(change.set),
    change.seq,
  );
}

const changeColumns = "id, target, target_id, change, fields, fields_set";

function changeRowFor(sql: SqlStorage, draftId: string, targetId: string): ChangeRow | null {
  const [row] = sql
    .exec<ChangeRow>(
      `SELECT ${changeColumns} FROM budget_draft_changes WHERE draft_id = ? AND target_id = ?`,
      draftId,
      targetId,
    )
    .toArray();
  return row ?? null;
}

function changeRowsOf(sql: SqlStorage, draftId: string): ChangeRow[] {
  return sql
    .exec<ChangeRow>(
      `SELECT ${changeColumns} FROM budget_draft_changes WHERE draft_id = ? ORDER BY id`,
      draftId,
    )
    .toArray();
}

function incomingFields(
  change: DraftChange,
  target: Target,
  kind: Kind,
): Fields | { problem: string } {
  const { fields } = change;
  if (kind === "remove") {
    return fields.case === undefined ? {} : { problem: "Taking something out changes no fields." };
  }
  if (target === "item") {
    if (fields.case !== "item") return { problem: "An item's change needs an item's fields." };
    const stored = storedItemFields(fields.value);
    if ("problem" in stored) return stored;
    if (stored.repeat !== undefined) {
      const rule = parseRepeat(stored.repeat);
      if (rule) stored.repeat = formatRepeat(rule);
    }
    return stored;
  }
  if (fields.case !== "line") return { problem: "A line's change needs a line's fields." };
  const stored = storedLineFields(fields.value);
  if ("problem" in stored) return stored;
  if (kind === "edit" && (stored.parent_id !== undefined || stored.budget_kind !== undefined)) {
    return { problem: draftRefusals.keepsPlace };
  }
  return stored;
}

function removeInDraft(
  sql: SqlStorage,
  setter: Setter,
  change: DraftChange,
  target: Target,
  existing: ChangeRow | null,
): Applied {
  if (existing && existing.target !== target) return { refused: "This is another kind of thing." };
  if (existing?.change === "add") {
    const seq = nextSeq(sql);
    return { seq, changed: takeBack(sql, change.draftId, existing, seq), unchanged: [] };
  }
  if (existing?.change === "remove") return noEffect(sql, [changeKey(existing.id)]);
  if (!existing) {
    const plan =
      target === "item" ? planItem(sql, change.targetId) : planLine(sql, change.targetId);
    if (plan === "deleted") return noEffect(sql, []);
    if (plan === "none") {
      return { refused: target === "item" ? draftRefusals.noSuchItem : draftRefusals.noSuchLine };
    }
  }
  const seq = nextSeq(sql);
  const id = existing?.id ?? newId();
  const set: FieldsSet = { change: [setter.at, setter.changeId] };
  if (existing) {
    sql.exec(
      `UPDATE budget_draft_changes SET change = 'remove', fields = '{}', fields_set = ?, seq = ?
       WHERE id = ?`,
      JSON.stringify(set),
      seq,
      id,
    );
  } else {
    insertChange(sql, {
      id,
      draftId: change.draftId,
      target,
      targetId: change.targetId,
      kind: "remove",
      fields: {},
      set,
      seq,
    });
  }
  return { seq, changed: [changeKey(id)], unchanged: [] };
}

function takeBack(sql: SqlStorage, draftId: string, row: ChangeRow, seq: number): RowKey[] {
  const linesAdded =
    row.target === "item" && row.change === "add"
      ? sql
          .exec<{ id: string }>(
            `SELECT id FROM budget_draft_changes WHERE draft_id = ? AND target = 'line'
               AND change = 'add' AND fields ->> 'parent_id' = ?`,
            draftId,
            row.target_id,
          )
          .toArray()
          .map(({ id }) => id)
      : [];
  const ids = [row.id, ...linesAdded];
  for (const id of ids) sql.exec("DELETE FROM budget_draft_changes WHERE id = ?", id);
  const keys = ids.map(changeKey);
  bury(
    sql,
    keys.map((key) => ({ ...key, visibleTo: null, seq })),
  );
  return keys;
}

function mergeFields(
  existing: ChangeRow | null,
  incoming: Fields,
  setter: Setter,
): { fields: Fields; set: FieldsSet; changed: boolean } {
  const fields: Record<string, unknown> = existing ? JSON.parse(existing.fields) : {};
  const set: FieldsSet = existing ? JSON.parse(existing.fields_set) : {};
  let changed = false;
  for (const [field, value] of Object.entries(incoming)) {
    const last = set[field];
    if (last && !isLater(setter, { at: last[0], changeId: last[1] })) continue;
    set[field] = [setter.at, setter.changeId];
    if (JSON.stringify(fields[field]) !== JSON.stringify(value)) changed = true;
    fields[field] = value;
  }
  return { fields: fields as Fields, set, changed };
}

type PlanItem = {
  title: string;
  budget_kind: BudgetKindName;
  amount: number;
  repeat: string;
  date: string | null;
  paid_by_hand: number;
};

function planItem(sql: SqlStorage, itemId: string): PlanItem | "deleted" | "none" {
  const [item] = sql
    .exec<PlanItem & { kind: string }>(
      `SELECT kind, title, budget_kind, amount, repeat, date, paid_by_hand FROM items
       WHERE id = ?`,
      itemId,
    )
    .toArray();
  if (item) return item.kind === "budget" ? item : "none";
  return buried(sql, "item", itemId) ? "deleted" : "none";
}

function planLine(sql: SqlStorage, lineId: string): { id: string } | "deleted" | "none" {
  const [line] = sql
    .exec<{ id: string }>(
      `SELECT list_lines.id FROM list_lines JOIN spaces ON spaces.id = list_lines.space_id
       WHERE list_lines.id = ? AND spaces.kind = 'budget'`,
      lineId,
    )
    .toArray();
  if (line) return line;
  return buried(sql, "list_line", lineId) ? "deleted" : "none";
}

function withImpliedByKind(
  plan: PlanItem | null,
  before: Fields,
  incoming: Fields,
): StoredItemFields {
  const fields = { ...(incoming as StoredItemFields) };
  const kind = fields.budget_kind;
  if (!kind) return fields;
  const was = before as StoredItemFields;
  const paidByHand = was.paid_by_hand ?? plan?.paid_by_hand === 1;
  const date = was.date ?? plan?.date ?? "";
  const repeat = was.repeat ?? plan?.repeat ?? "";
  if (!canBePaidByHand(kind) && fields.paid_by_hand === undefined && paidByHand) {
    fields.paid_by_hand = false;
  }
  if (!hasDueDate(kind)) {
    if (fields.date === undefined && date !== "") fields.date = "";
    if (fields.repeat === undefined && repeat !== budgetRule) fields.repeat = budgetRule;
  }
  return fields;
}

function itemProblem(plan: PlanItem | null, fields: StoredItemFields): string | null {
  const kind = fields.budget_kind ?? plan?.budget_kind;
  const title = fields.title ?? plan?.title ?? "";
  const budget = budgetFieldsIn(
    create(ItemCreateSchema, {
      budgetKind: kind ? budgetKindNamed(kind) : BudgetKind.UNSPECIFIED,
      amount: BigInt(fields.amount ?? plan?.amount ?? 0),
      repeat: fields.repeat ?? plan?.repeat ?? "",
      date: fields.date ?? plan?.date ?? "",
      paidByHand: fields.paid_by_hand ?? plan?.paid_by_hand === 1,
    }),
  );
  if ("problem" in budget) return budget.problem;
  const problem =
    itemTitleProblem(title) ??
    (fields.position === undefined ? null : itemPositionProblem(fields.position));
  if (problem) return problem;
  const { statement } = fields;
  if (!statement) return null;
  if (kind !== "debt") return debtRefusals.onlyDebts;
  if (!isIsoDate(statement.on)) return "A statement's day must be a day, as in “2026-12-01”.";
  return (
    debtBalanceProblem(statement.balance) ??
    (statement.rate === undefined ? null : debtRateProblem(statement.rate))
  );
}

function lineProblem(
  sql: SqlStorage,
  draftId: string,
  kind: Kind,
  existing: ChangeRow | null,
  fields: StoredLineFields,
): string | null {
  const problem =
    (fields.markdown === undefined ? null : listLineProblem(fields.markdown)) ??
    (fields.position === undefined ? null : listLinePositionProblem(fields.position));
  if (problem || kind !== "add") return problem;
  if (existing) {
    const added = JSON.parse(existing.fields) as StoredLineFields;
    const moved = fields.parent_id !== added.parent_id || fields.budget_kind !== added.budget_kind;
    return moved ? draftRefusals.keepsPlace : null;
  }
  if (fields.position === undefined) return listLinePositionProblem("");
  if (fields.parent_id === undefined) {
    return fields.budget_kind
      ? null
      : "A line at the top of the Budget space's list is in a kind's section.";
  }
  if (fields.budget_kind) {
    return "Only a line at the top of the Budget space's list is in a kind's section.";
  }
  const parent = changeRowFor(sql, draftId, fields.parent_id);
  if (parent?.change === "remove") return draftRefusals.underRemoved;
  if (parent?.change === "add" && parent.target === "item") return null;
  return typeof planItem(sql, fields.parent_id) === "object" ? null : draftRefusals.noSuchItem;
}

function budgetSpaceId(sql: SqlStorage): string | null {
  const [space] = sql.exec<{ id: string }>("SELECT id FROM spaces WHERE kind = 'budget'").toArray();
  return space?.id ?? null;
}

function planNow(sql: SqlStorage, budget: string): BudgetPlan {
  const keysOf = (kind: RowKey["kind"], query: string): RowKey[] =>
    sql
      .exec<{ id: string }>(query, budget)
      .toArray()
      .map(({ id }) => ({ kind, id }));
  const rows = readRows(sql, [
    ...keysOf("item", "SELECT id FROM items WHERE space_id = ? ORDER BY id"),
    ...keysOf("list_line", "SELECT id FROM list_lines WHERE space_id = ? ORDER BY id"),
    ...keysOf(
      "debt_statement",
      `SELECT debt_statements.id FROM debt_statements
       JOIN items ON items.id = debt_statements.item_id
       WHERE items.space_id = ? ORDER BY debt_statements.id`,
    ),
  ]).map(({ row }) => row.row);
  return create(BudgetPlanSchema, {
    items: rows.flatMap((row) => (row.case === "item" ? [row.value] : [])),
    lines: rows.flatMap((row) => (row.case === "listLine" ? [row.value] : [])),
    statements: latestStatements(
      rows.flatMap((row) => (row.case === "debtStatement" ? [row.value] : [])),
    ),
  });
}

function fieldsOf(change: BudgetDraftChange): Fields {
  const { fields } = change;
  if (fields.case === undefined) return {};
  const stored =
    fields.case === "item" ? storedItemFields(fields.value) : storedLineFields(fields.value);
  return "problem" in stored ? {} : stored;
}

type By = {
  sql: SqlStorage;
  memberId: string;
  setter: Setter;
  budget: string;
  now: number;
  today: string;
};

function addItem({ sql, memberId, setter, budget }: By, row: ChangeRow): Applied[] {
  const fields = JSON.parse(row.fields) as StoredItemFields;
  const kind = fields.budget_kind;
  const item = create(ItemCreateSchema, {
    itemId: row.target_id,
    kind: ItemKind.BUDGET,
    spaceId: budget,
    title: fields.title ?? "",
    budgetKind: kind ? budgetKindNamed(kind) : BudgetKind.UNSPECIFIED,
    amount: BigInt(fields.amount ?? 0),
    repeat: fields.repeat ?? "",
    date: fields.date ?? "",
    paidByHand: fields.paid_by_hand ?? false,
  });
  const created = named(fields.title, createItem(sql, memberId, setter, item, fields.position));
  if ("refused" in created || !fields.statement) return [created];
  return [created, setStatement(sql, memberId, setter, row.target_id, fields)];
}

function editItem({ sql, memberId, setter, today }: By, row: ChangeRow): Applied[] {
  const fields = JSON.parse(row.fields) as StoredItemFields;
  const id = row.target_id;
  const [current] = sql
    .exec<{
      title: string;
      budget_kind: BudgetKindName | null;
      repeat: string | null;
      date: string | null;
      paid_by_hand: number;
    }>("SELECT title, budget_kind, repeat, date, paid_by_hand FROM items WHERE id = ?", id)
    .toArray();
  if (!current) return [];
  const applied: Applied[] = [];
  const drafted = fields.date ?? current.date ?? "";
  const byHandNow = fields.paid_by_hand === true && current.paid_by_hand === 0;
  const date =
    byHandNow && today !== ""
      ? dueDateFrom(drafted, fields.repeat ?? current.repeat ?? "", today)
      : drafted;
  const setsDate = fields.date !== undefined || date !== (current.date ?? "");
  let kind = current.budget_kind;
  let dated = false;
  if (fields.budget_kind && fields.budget_kind !== kind) {
    const gainsDate = kind !== null && !hasDueDate(kind) && hasDueDate(fields.budget_kind);
    const change = create(ItemSetBudgetKindSchema, {
      itemId: id,
      budgetKind: budgetKindNamed(fields.budget_kind),
      date: gainsDate ? date : "",
    });
    applied.push(setItemBudgetKind(sql, memberId, setter, change));
    kind = fields.budget_kind;
    dated = gainsDate;
  }
  if (fields.title !== undefined) {
    applied.push(setItemField(sql, memberId, setter, id, "title", fields.title));
  }
  if (fields.amount !== undefined) {
    const amount = BigInt(fields.amount);
    applied.push(
      setItemAmount(sql, memberId, setter, create(ItemSetAmountSchema, { itemId: id, amount })),
    );
  }
  if (fields.repeat !== undefined) {
    const repeat = create(ItemSetRepeatSchema, {
      itemId: id,
      repeat: fields.repeat,
      repeatFrom: RepeatFrom.SCHEDULE,
    });
    applied.push(setItemRepeat(sql, memberId, setter, repeat));
  }
  if (setsDate && !dated && kind !== null && hasDueDate(kind)) {
    applied.push(setItemField(sql, memberId, setter, id, "date", date));
  }
  if (fields.paid_by_hand !== undefined) {
    const paid = create(ItemSetPaidByHandSchema, { itemId: id, paidByHand: fields.paid_by_hand });
    applied.push(setItemPaidByHand(sql, memberId, setter, paid));
  }
  if (fields.position !== undefined) {
    const position = create(ItemSetPositionSchema, { itemId: id, position: fields.position });
    applied.push(setItemPosition(sql, memberId, setter, position));
  }
  if (fields.statement) applied.push(setStatement(sql, memberId, setter, id, fields));
  return applied.map((each) => named(fields.title ?? current.title, each));
}

function setStatement(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  itemId: string,
  { statement }: StoredItemFields,
): Applied {
  if (!statement) return { refused: debtRefusals.onlyDebts };
  const change = create(DebtSetStatementSchema, {
    statementId: newId(),
    itemId,
    on: statement.on,
    balance: BigInt(statement.balance),
    ...(statement.rate === undefined ? {} : { rate: statement.rate }),
  });
  return setDebtStatement(sql, memberId, setter, change);
}

function addLine({ sql, memberId, setter, budget }: By, row: ChangeRow): Applied[] {
  const fields = JSON.parse(row.fields) as StoredLineFields;
  const line = create(ListLineCreateSchema, {
    lineId: row.target_id,
    spaceId: budget,
    parentId: fields.parent_id ?? "",
    position: fields.position ?? "",
    markdown: fields.markdown ?? "",
    budgetKind: fields.budget_kind ? budgetKindNamed(fields.budget_kind) : BudgetKind.UNSPECIFIED,
  });
  return [createListLine(sql, memberId, setter, line)];
}

function editLine({ sql, memberId, setter }: By, row: ChangeRow): Applied[] {
  const fields = JSON.parse(row.fields) as StoredLineFields;
  const lineId = row.target_id;
  const [current] = sql
    .exec<{ parent_id: string | null }>("SELECT parent_id FROM list_lines WHERE id = ?", lineId)
    .toArray();
  if (!current) return [];
  const applied: Applied[] = [];
  if (fields.markdown !== undefined) {
    const edit = create(ListLineEditSchema, { lineId, markdown: fields.markdown });
    applied.push(editListLine(sql, memberId, setter, edit));
  }
  if (fields.position !== undefined) {
    const move = create(ListLineMoveSchema, {
      lineId,
      parentId: current.parent_id ?? "",
      position: fields.position,
    });
    applied.push(moveListLine(sql, memberId, setter, move));
  }
  return applied;
}

function named(title: string | undefined, applied: Applied): Applied {
  return "refused" in applied && title ? { refused: `“${title}”: ${applied.refused}` } : applied;
}
